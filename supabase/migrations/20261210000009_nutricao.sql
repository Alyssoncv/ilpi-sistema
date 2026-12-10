-- Nutricionista no prontuário: MAN (Mini Avaliação Nutricional), estado do idoso, observação
-- nutricional, receituário (suplementos entram na medicação do dia) e pedido de exames.
--
-- Regras:
--   * Quem registra: a nutricionista, supervisor ou administrador.
--   * Quem lê: quem vê o prontuário completo (gestores, enfermeira, quem dá medicação) e a
--     nutricionista, que passa a ver o prontuário também.
--   * Nada disso é alterado nem apagado depois de salvo (registro de saúde).
--   * Suplemento receitado vira uma prescrição "aguardando" e só entra na medicação do dia
--     depois que a enfermeira aprovar, igual aos remédios.
--   * MAN a cada 2 meses. Com alguma vencida, a nutricionista recebe um alerta por dia no celular.

set check_function_bodies = off;

-- CRN/COREN para assinar documentos.
alter table public.perfis add column registro_profissional text;

-- Dados da instituição para o cabeçalho dos documentos.
create table public.config_instituicao (
  id boolean primary key default true check (id),
  nome text not null default 'ILPI',
  endereco text,
  telefone text,
  cnpj text
);
insert into public.config_instituicao default values;

create or replace function public.eh_nutricionista() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select nutricionista from public.perfis where id = auth.uid() and ativo), false)
$$;

create or replace function public.pode_registrar_nutricao() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_gestor() or public.eh_nutricionista()
$$;

-- A nutricionista passa a ver o prontuário completo.
create or replace function public.pode_ver_prontuario() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_gestor() or public.pode_ver_medicacao() or public.eh_nutricionista()
$$;

-- ---------------------------------------------------------------------------
-- MAN
-- ---------------------------------------------------------------------------
create table public.avaliacoes_man (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  avaliado_em date not null default (now() at time zone 'America/Sao_Paulo')::date,
  peso_kg numeric(5, 1) check (peso_kg between 20 and 250),
  altura_m numeric(3, 2) check (altura_m between 1 and 2.3),
  imc numeric(4, 1),
  circ_braco_cm numeric(4, 1) check (circ_braco_cm between 10 and 60),
  circ_panturrilha_cm numeric(4, 1) check (circ_panturrilha_cm between 10 and 70),
  respostas jsonb not null default '{}',
  pontos_triagem numeric(3, 1) not null check (pontos_triagem between 0 and 14),
  pontos_total numeric(3, 1) check (pontos_total between 0 and 30), -- vazio = só triagem
  classificacao text not null check (classificacao in ('normal', 'risco', 'desnutricao')),
  observacao text,
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now()
);
create index avaliacoes_man_residente on public.avaliacoes_man (residente_id, avaliado_em desc);

-- Estado do idoso e observação nutricional.
create table public.nutricao_registros (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  tipo text not null check (tipo in ('estado', 'observacao')),
  texto text not null check (length(trim(texto)) > 0),
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now()
);
create index nutricao_registros_residente on public.nutricao_registros (residente_id, criado_em desc);

-- Receituário nutricional e pedido de exames (documentos para imprimir).
create table public.nutricao_documentos (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  tipo text not null check (tipo in ('receituario', 'pedido_exame')),
  texto text not null default '',
  receita_id uuid references public.receitas (id), -- suplementos enviados para a medicação
  consulta_id uuid references public.consultas (id), -- pedido de exame já marcado
  dispensado boolean not null default false, -- pedido que não será marcado
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now()
);
create index nutricao_documentos_residente on public.nutricao_documentos (residente_id, criado_em desc);

create trigger avaliacoes_man_imutaveis before update or delete on public.avaliacoes_man
  for each row execute function public.bloquear_alteracao();
create trigger nutricao_registros_imutaveis before update or delete on public.nutricao_registros
  for each row execute function public.bloquear_alteracao();

-- Do documento só muda a ligação com a consulta (quem marca o exame) ou o "dispensado".
create or replace function public.documento_nutricao_fixo() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Documentos não podem ser apagados' using errcode = '42501';
  end if;
  if (new.residente_id, new.tipo, new.texto, new.receita_id, new.registrado_por, new.criado_em)
     is distinct from (old.residente_id, old.tipo, old.texto, old.receita_id, old.registrado_por, old.criado_em) then
    raise exception 'O conteúdo do documento não pode ser alterado' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger nutricao_documentos_fixos before update or delete on public.nutricao_documentos
  for each row execute function public.documento_nutricao_fixo();

-- ---------------------------------------------------------------------------
-- Emitir receituário (com suplementos) ou pedido de exames
-- p_suplementos: [{"medicamento","apresentacao","dose","horarios":["08:00"],"fim":"AAAA-MM-DD"|null,"instrucoes"}]
-- ---------------------------------------------------------------------------
create or replace function public.emitir_documento_nutricao(
  p_residente uuid, p_tipo text, p_texto text, p_suplementos jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_eu public.perfis;
  v_receita uuid;
  v_id uuid;
  v_s jsonb;
  v_qtd integer := coalesce(jsonb_array_length(case when jsonb_typeof(p_suplementos) = 'array' then p_suplementos end), 0);
begin
  if not public.pode_registrar_nutricao() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_tipo not in ('receituario', 'pedido_exame') then
    raise exception 'Tipo de documento inválido' using errcode = 'P0001';
  end if;
  if p_tipo = 'pedido_exame' and length(trim(coalesce(p_texto, ''))) = 0 then
    raise exception 'Escreva os exames pedidos' using errcode = 'P0001';
  end if;
  if p_tipo = 'receituario' and length(trim(coalesce(p_texto, ''))) = 0 and v_qtd = 0 then
    raise exception 'Escreva as orientações ou inclua um suplemento' using errcode = 'P0001';
  end if;
  select * into v_eu from public.perfis where id = auth.uid();

  if p_tipo = 'receituario' and v_qtd > 0 then
    insert into public.receitas (residente_id, medico, crm, data_receita, observacoes, criado_por)
    values (p_residente, v_eu.nome, v_eu.registro_profissional, (now() at time zone 'America/Sao_Paulo')::date,
            'Receituário nutricional', auth.uid())
    returning id into v_receita;
    for v_s in select * from jsonb_array_elements(p_suplementos) loop
      insert into public.prescricoes (receita_id, residente_id, medicamento, apresentacao, dose, via, horarios,
                                      fim, instrucoes, criado_por)
      values (v_receita, p_residente, trim(v_s ->> 'medicamento'), nullif(trim(v_s ->> 'apresentacao'), ''),
              trim(v_s ->> 'dose'), 'oral',
              array(select x::time from jsonb_array_elements_text(coalesce(v_s -> 'horarios', '[]')) x order by 1),
              nullif(v_s ->> 'fim', '')::date, nullif(trim(v_s ->> 'instrucoes'), ''), auth.uid());
    end loop;
  end if;

  insert into public.nutricao_documentos (residente_id, tipo, texto, receita_id)
  values (p_residente, p_tipo, trim(coalesce(p_texto, '')), v_receita)
  returning id into v_id;
  return v_id;
end $$;

-- Quem marca o exame liga o pedido à consulta (ou dispensa).
create or replace function public.resolver_pedido_exame(p_pedido uuid, p_consulta uuid, p_dispensar boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_gestor() then
    raise exception 'Apenas gestores marcam exames' using errcode = '42501';
  end if;
  update public.nutricao_documentos
     set consulta_id = coalesce(p_consulta, consulta_id), dispensado = coalesce(p_dispensar, dispensado)
   where id = p_pedido and tipo = 'pedido_exame';
end $$;

-- ---------------------------------------------------------------------------
-- Alerta diário de MAN vencida (a partir das 8h, uma vez por dia)
-- ---------------------------------------------------------------------------
create table public.nutricao_avisos (
  dia date primary key,
  enviado_em timestamptz not null default now()
);

create or replace function public.man_vencidas() returns table (residente_id uuid, ultima date)
language sql stable security definer set search_path = public as $$
  select r.id, max(a.avaliado_em)
    from public.residentes r
    left join public.avaliacoes_man a on a.residente_id = r.id
   where r.ativo
   group by r.id
  having max(a.avaliado_em) is null
      or max(a.avaliado_em) + interval '2 months' <= (now() at time zone 'America/Sao_Paulo')::date
$$;

create or replace function public.aviso_man_pendente() returns table (dia date, qtd integer, perfil_id uuid)
language sql stable security definer set search_path = public as $$
  with hoje as (select (now() at time zone 'America/Sao_Paulo') as t),
  n as (select count(*)::int as qtd from public.man_vencidas())
  select h.t::date, n.qtd, p.id
    from hoje h, n
    join public.perfis p on p.ativo and p.nutricionista
   where h.t::time >= '08:00'
     and n.qtd > 0
     and not exists (select 1 from public.nutricao_avisos v where v.dia = h.t::date)
$$;

create or replace function public.marcar_aviso_man(p_dia date) returns void
language sql security definer set search_path = public as $$
  insert into public.nutricao_avisos (dia) values (p_dia) on conflict do nothing;
$$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.config_instituicao enable row level security;
alter table public.avaliacoes_man enable row level security;
alter table public.nutricao_registros enable row level security;
alter table public.nutricao_documentos enable row level security;
alter table public.nutricao_avisos enable row level security;

create policy config_instituicao_ler on public.config_instituicao for select to authenticated
  using (public.meu_papel() is not null);
create policy config_instituicao_admin on public.config_instituicao for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy man_ver on public.avaliacoes_man for select to authenticated using (public.pode_ver_prontuario());
create policy man_criar on public.avaliacoes_man for insert to authenticated
  with check (public.pode_registrar_nutricao() and registrado_por = auth.uid());

create policy nutricao_registros_ver on public.nutricao_registros for select to authenticated
  using (public.pode_ver_prontuario());
create policy nutricao_registros_criar on public.nutricao_registros for insert to authenticated
  with check (public.pode_registrar_nutricao() and registrado_por = auth.uid());

-- Documentos: criados só pela função emitir_documento_nutricao.
create policy nutricao_documentos_ver on public.nutricao_documentos for select to authenticated
  using (public.pode_ver_prontuario());

-- A nutricionista vê as receitas e prescrições que ela mesma criou (para acompanhar a aprovação).
create policy receitas_ver_nutricao on public.receitas for select to authenticated
  using (public.eh_nutricionista() and criado_por = auth.uid());
create policy prescricoes_ver_nutricao on public.prescricoes for select to authenticated
  using (public.eh_nutricionista() and criado_por = auth.uid());

grant select, update on public.config_instituicao to authenticated;
grant select, insert on public.avaliacoes_man, public.nutricao_registros to authenticated;
grant select on public.nutricao_documentos to authenticated;
grant all on public.config_instituicao, public.avaliacoes_man, public.nutricao_registros, public.nutricao_documentos,
  public.nutricao_avisos to service_role;

revoke execute on function public.emitir_documento_nutricao(uuid, text, text, jsonb),
  public.resolver_pedido_exame(uuid, uuid, boolean) from public, anon;
grant execute on function public.emitir_documento_nutricao(uuid, text, text, jsonb),
  public.resolver_pedido_exame(uuid, uuid, boolean), public.eh_nutricionista(), public.pode_registrar_nutricao(),
  public.pode_ver_prontuario() to authenticated, service_role;
revoke execute on function public.man_vencidas(), public.aviso_man_pendente(), public.marcar_aviso_man(date)
  from public, anon, authenticated;
grant execute on function public.man_vencidas(), public.aviso_man_pendente(), public.marcar_aviso_man(date) to service_role;
