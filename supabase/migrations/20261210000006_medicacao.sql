-- Fase 2, parte 1: receitas, prescrições e medicação do dia.
--
-- Regras:
--   * Uma prescrição só entra na medicação do dia depois de aprovada por quem "aprova receitas"
--     (enfermeira) ou pelo administrador.
--   * O conteúdo de uma prescrição não muda depois de criada. Para mudar a dose, cria-se outra
--     e a antiga é suspensa. Assim o histórico fica completo.
--   * Cada dose registrada (dado, recusado, não dado) é permanente: não pode ser alterada nem apagada.
--   * Só registra dose quem "dá medicação" (marcado na Equipe), supervisor ou administrador.

set check_function_bodies = off;

-- Permissões por pessoa, marcadas pelo administrador na tela Equipe.
alter table public.perfis add column da_medicacao boolean not null default false;
alter table public.perfis add column aprova_receitas boolean not null default false;

create type public.controle_medicamento as enum ('nenhum', 'branca', 'azul', 'amarela');
create type public.status_prescricao as enum ('aguardando', 'ativa', 'suspensa', 'recusada');
create type public.resultado_dose as enum ('dado', 'recusado', 'nao_dado');

create or replace function public.pode_dar_medicacao() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel in ('admin', 'supervisor') or da_medicacao
                   from public.perfis where id = auth.uid() and ativo), false)
$$;

create or replace function public.pode_aprovar_receita() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'admin' or aprova_receitas
                   from public.perfis where id = auth.uid() and ativo), false)
$$;

create or replace function public.pode_ver_medicacao() returns boolean
language sql stable security definer set search_path = public as $$
  select public.pode_dar_medicacao() or public.pode_aprovar_receita()
$$;

-- Quem pode cadastrar receitas: gestores e a enfermeira.
create or replace function public.pode_cadastrar_receita() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_gestor() or public.pode_aprovar_receita()
$$;

-- ---------------------------------------------------------------------------
-- Receitas (o documento do médico) e prescrições (cada remédio da receita)
-- ---------------------------------------------------------------------------
create table public.receitas (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  medico text,
  crm text,
  data_receita date,
  consulta_id uuid references public.consultas (id),
  arquivos text[] not null default '{}', -- caminhos no bucket "documentos" (receitas/<residente>/...)
  observacoes text,
  criado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now()
);
create index receitas_residente on public.receitas (residente_id, criado_em desc);

create table public.prescricoes (
  id uuid primary key default gen_random_uuid(),
  receita_id uuid references public.receitas (id),
  residente_id uuid not null references public.residentes (id),
  medicamento text not null check (length(trim(medicamento)) > 0),
  apresentacao text,               -- ex.: "500 mg comprimido", "gotas 200 mg/ml"
  dose text not null check (length(trim(dose)) > 0), -- ex.: "1 comprimido", "20 gotas"
  via text not null default 'oral',
  horarios time[] not null default '{}',
  se_necessario boolean not null default false,
  indicacao text,                  -- para "se necessário": quando dar (ex.: dor, febre acima de 37,8)
  inicio date not null default (now() at time zone 'America/Sao_Paulo')::date,
  fim date,
  controle public.controle_medicamento not null default 'nenhum',
  instrucoes text,
  status public.status_prescricao not null default 'aguardando',
  criado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now(),
  aprovado_por uuid references public.perfis (id),
  aprovado_em timestamptz,
  encerrado_por uuid references public.perfis (id),
  encerrado_em timestamptz,
  motivo_encerramento text,
  constraint prescricao_horarios check (se_necessario or cardinality(horarios) > 0),
  constraint prescricao_periodo check (fim is null or fim >= inicio)
);
create index prescricoes_residente on public.prescricoes (residente_id, status);
create index prescricoes_ativas on public.prescricoes (status) where status = 'ativa';

-- O conteúdo clínico não muda depois de criado; só a situação (aprovar, recusar, suspender).
create or replace function public.prescricao_so_status() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Prescrições não podem ser apagadas. Use Suspender.' using errcode = '42501';
  end if;
  if (new.receita_id, new.residente_id, new.medicamento, new.apresentacao, new.dose, new.via, new.horarios,
      new.se_necessario, new.indicacao, new.inicio, new.fim, new.controle, new.instrucoes, new.criado_por, new.criado_em)
     is distinct from
     (old.receita_id, old.residente_id, old.medicamento, old.apresentacao, old.dose, old.via, old.horarios,
      old.se_necessario, old.indicacao, old.inicio, old.fim, old.controle, old.instrucoes, old.criado_por, old.criado_em) then
    raise exception 'Para mudar a prescrição, cadastre uma nova e suspenda esta.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger prescricoes_conteudo_fixo before update or delete on public.prescricoes
  for each row execute function public.prescricao_so_status();

create trigger receitas_imutaveis before update or delete on public.receitas
  for each row execute function public.bloquear_alteracao();

-- ---------------------------------------------------------------------------
-- Doses registradas
-- ---------------------------------------------------------------------------
create table public.administracoes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,  -- gerado no celular: reenvio não duplica
  prescricao_id uuid not null references public.prescricoes (id),
  residente_id uuid not null references public.residentes (id),
  previsto_em timestamptz,          -- horário da prescrição; vazio para "se necessário"
  resultado public.resultado_dose not null,
  motivo text,
  observacao text,
  administrado_em timestamptz not null,
  registrado_por uuid not null references public.perfis (id),
  criado_em timestamptz not null default now()
);
create unique index administracoes_uma_por_horario on public.administracoes (prescricao_id, previsto_em)
  where previsto_em is not null;
create index administracoes_dia on public.administracoes (administrado_em);
create trigger administracoes_imutaveis before update or delete on public.administracoes
  for each row execute function public.bloquear_alteracao();

-- Conferência com a folha de papel no fim de cada turno (período em paralelo).
create table public.conferencias_papel (
  id uuid primary key default gen_random_uuid(),
  dia date not null,
  turno public.turno not null,
  confere boolean not null,
  divergencias text,
  conferido_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now(),
  constraint divergencia_descrita check (confere or length(trim(coalesce(divergencias, ''))) > 0)
);
create trigger conferencias_papel_imutaveis before update or delete on public.conferencias_papel
  for each row execute function public.bloquear_alteracao();

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------
alter table public.receitas enable row level security;
alter table public.prescricoes enable row level security;
alter table public.administracoes enable row level security;
alter table public.conferencias_papel enable row level security;

create policy receitas_ver on public.receitas for select to authenticated using (public.pode_ver_medicacao());
create policy receitas_criar on public.receitas for insert to authenticated
  with check (public.pode_cadastrar_receita() and criado_por = auth.uid());

create policy prescricoes_ver on public.prescricoes for select to authenticated using (public.pode_ver_medicacao());
-- Nasce sempre aguardando aprovação; aprovar/recusar/suspender só pelas funções abaixo.
create policy prescricoes_criar on public.prescricoes for insert to authenticated
  with check (public.pode_cadastrar_receita() and criado_por = auth.uid() and status = 'aguardando'
              and aprovado_por is null and aprovado_em is null and encerrado_por is null and encerrado_em is null);

create policy administracoes_ver on public.administracoes for select to authenticated using (public.pode_ver_medicacao());

create policy conferencias_papel_ver on public.conferencias_papel for select to authenticated
  using (public.pode_ver_medicacao());
create policy conferencias_papel_criar on public.conferencias_papel for insert to authenticated
  with check (public.pode_cadastrar_receita() and conferido_por = auth.uid());

grant select, insert on public.receitas, public.prescricoes, public.conferencias_papel to authenticated;
grant select on public.administracoes to authenticated;
grant all on public.receitas, public.prescricoes, public.administracoes, public.conferencias_papel to service_role;

-- Fotos das receitas no bucket "documentos", pasta receitas/<residente>/...
create policy documentos_receitas_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and (storage.foldername(name))[1] = 'receitas' and public.pode_cadastrar_receita());
create policy documentos_receitas_ver on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and (storage.foldername(name))[1] = 'receitas' and public.pode_ver_medicacao());

-- ---------------------------------------------------------------------------
-- Aprovar, recusar e suspender
-- ---------------------------------------------------------------------------
create or replace function public.aprovar_prescricao(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode_aprovar_receita() then
    raise exception 'Só a enfermeira (ou o administrador) aprova receitas' using errcode = '42501';
  end if;
  update public.prescricoes set status = 'ativa', aprovado_por = auth.uid(), aprovado_em = now()
   where id = p_id and status = 'aguardando';
  if not found then raise exception 'Prescrição não está aguardando aprovação' using errcode = 'P0001'; end if;
end $$;

create or replace function public.recusar_prescricao(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode_aprovar_receita() then
    raise exception 'Só a enfermeira (ou o administrador) recusa receitas' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo' using errcode = 'P0001';
  end if;
  update public.prescricoes
     set status = 'recusada', encerrado_por = auth.uid(), encerrado_em = now(), motivo_encerramento = trim(p_motivo)
   where id = p_id and status = 'aguardando';
  if not found then raise exception 'Prescrição não está aguardando aprovação' using errcode = 'P0001'; end if;
end $$;

create or replace function public.suspender_prescricao(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode_cadastrar_receita() then
    raise exception 'Sem permissão para suspender' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo' using errcode = 'P0001';
  end if;
  update public.prescricoes
     set status = 'suspensa', encerrado_por = auth.uid(), encerrado_em = now(), motivo_encerramento = trim(p_motivo)
   where id = p_id and status in ('aguardando', 'ativa');
  if not found then raise exception 'Prescrição já está encerrada' using errcode = 'P0001'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Doses do dia: cada horário de cada prescrição válida, com o registro (se houver).
-- ---------------------------------------------------------------------------
create or replace function public.doses_do_dia(p_dia date)
returns table (
  prescricao_id uuid,
  residente_id uuid,
  residente_nome text,
  quarto text,
  medicamento text,
  apresentacao text,
  dose text,
  via text,
  instrucoes text,
  controle public.controle_medicamento,
  previsto_em timestamptz,
  administracao_id uuid,
  resultado public.resultado_dose,
  motivo text,
  administrado_em timestamptz,
  registrado_por_nome text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pode_ver_medicacao() then
    raise exception 'Sem acesso à medicação' using errcode = '42501';
  end if;
  return query
  with horarios as (
    select p.*, ((p_dia + h) at time zone 'America/Sao_Paulo') as quando
      from public.prescricoes p
      cross join lateral unnest(p.horarios) as h
     where p.aprovado_em is not null
       and p.inicio <= p_dia and (p.fim is null or p.fim >= p_dia)
  )
  select x.id, x.residente_id, r.nome, r.quarto, x.medicamento, x.apresentacao, x.dose, x.via, x.instrucoes,
         x.controle, x.quando, a.id, a.resultado, a.motivo, a.administrado_em, pf.nome
    from horarios x
    join public.residentes r on r.id = x.residente_id
    left join public.administracoes a on a.prescricao_id = x.id and a.previsto_em = x.quando
    left join public.perfis pf on pf.id = a.registrado_por
   where r.ativo
     -- Suspensa: some dali para frente, mas o que já foi registrado continua aparecendo.
     and (x.encerrado_em is null or x.encerrado_em > x.quando or a.id is not null)
   order by x.quando, r.nome, x.medicamento;
end $$;

-- ---------------------------------------------------------------------------
-- Registrar dose (usado pelo celular, inclusive quando estava sem internet)
-- ---------------------------------------------------------------------------
create or replace function public.registrar_dose(
  p_client_id uuid,
  p_prescricao_id uuid,
  p_previsto_em timestamptz,
  p_resultado public.resultado_dose,
  p_motivo text,
  p_observacao text,
  p_administrado_em timestamptz
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_existente uuid;
  v_p public.prescricoes;
  v_id uuid;
  v_quando timestamptz;
begin
  if not public.pode_dar_medicacao() then
    raise exception 'Você não está liberado para registrar medicação' using errcode = '42501';
  end if;

  select id into v_existente from public.administracoes where client_id = p_client_id;
  if v_existente is not null then
    return v_existente;
  end if;

  select * into v_p from public.prescricoes where id = p_prescricao_id;
  if v_p.id is null or v_p.aprovado_em is null then
    raise exception 'Prescrição não encontrada ou não aprovada' using errcode = 'P0001';
  end if;

  if p_previsto_em is null then
    if not v_p.se_necessario then
      raise exception 'Informe o horário da dose' using errcode = 'P0001';
    end if;
    if v_p.status <> 'ativa' then
      raise exception 'Esta prescrição foi suspensa' using errcode = 'P0001';
    end if;
    if p_resultado = 'dado' and length(trim(coalesce(p_motivo, ''))) = 0 then
      raise exception 'Informe o motivo de dar o remédio "se necessário"' using errcode = 'P0001';
    end if;
  else
    if not ((p_previsto_em at time zone 'America/Sao_Paulo')::time = any (v_p.horarios))
       or (p_previsto_em at time zone 'America/Sao_Paulo')::date < v_p.inicio
       or (v_p.fim is not null and (p_previsto_em at time zone 'America/Sao_Paulo')::date > v_p.fim) then
      raise exception 'Horário fora da prescrição' using errcode = 'P0001';
    end if;
    if v_p.encerrado_em is not null and v_p.encerrado_em <= p_previsto_em then
      raise exception 'Esta prescrição foi suspensa antes deste horário' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.administracoes where prescricao_id = p_prescricao_id and previsto_em = p_previsto_em) then
      raise exception 'Esta dose já foi registrada por outra pessoa' using errcode = 'P0001';
    end if;
  end if;

  if p_resultado <> 'dado' and length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo' using errcode = 'P0001';
  end if;

  v_quando := least(coalesce(p_administrado_em, now()), now() + interval '5 minutes');

  insert into public.administracoes (client_id, prescricao_id, residente_id, previsto_em, resultado, motivo,
                                     observacao, administrado_em, registrado_por)
  values (p_client_id, p_prescricao_id, v_p.residente_id, p_previsto_em, p_resultado, nullif(trim(p_motivo), ''),
          nullif(trim(p_observacao), ''), v_quando, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.aprovar_prescricao(uuid), public.recusar_prescricao(uuid, text),
  public.suspender_prescricao(uuid, text), public.doses_do_dia(date),
  public.registrar_dose(uuid, uuid, timestamptz, public.resultado_dose, text, text, timestamptz)
  from public, anon;
grant execute on function public.aprovar_prescricao(uuid), public.recusar_prescricao(uuid, text),
  public.suspender_prescricao(uuid, text), public.doses_do_dia(date),
  public.registrar_dose(uuid, uuid, timestamptz, public.resultado_dose, text, text, timestamptz),
  public.pode_dar_medicacao(), public.pode_aprovar_receita(), public.pode_ver_medicacao(), public.pode_cadastrar_receita()
  to authenticated, service_role;
