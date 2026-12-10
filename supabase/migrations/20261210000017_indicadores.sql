-- Fase 3, parte 5: indicadores da RDC 502/2021 (Anexo; Goiás: Resolução SES-GO 30/2026,
-- lançar no sistema estadual até o dia 10 do mês seguinte), eventos sentinela (art. 55,
-- notificar imediatamente a vigilância) e consolidado anual (art. 60, janeiro).
--
-- Regras (combinadas com o Alysson):
--   * Só a enfermeira RT (aprova receitas) e o administrador veem e fecham os indicadores.
--   * O sistema sugere os números do mês; a enfermeira confere, corrige e fecha.
--   * Intercorrência "Queda com lesão" ou "Tentativa de suicídio" abre a notificação de evento
--     sentinela (rascunho) e avisa na hora a enfermeira e o administrador.
--   * Óbito, alta e transferência ficam na saída do residente (cadastro).

set check_function_bodies = off;

alter table public.residentes add column saida_tipo text check (saida_tipo in ('obito', 'alta', 'transferencia'));
alter table public.residentes add column saida_data date;
alter table public.residentes add column saida_obs text;
alter table public.residentes add constraint saida_completa check ((saida_tipo is null) = (saida_data is null));

create or replace function public.pode_indicadores() returns boolean
language sql stable security definer set search_path = public as $$
  select public.pode_aprovar_receita()
$$;

-- ---------------------------------------------------------------------------
-- Eventos sentinela (FORM-02)
-- ---------------------------------------------------------------------------
create table public.eventos_sentinela (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  tipo text not null check (tipo in ('queda_lesao', 'tentativa_suicidio')),
  ocorrido_em timestamptz not null,
  local text,
  testemunha text,
  descricao text,
  lesoes text,
  conduta text,
  encaminhamento text check (encaminhamento in ('nao_houve', 'samu', 'remocao')),
  remocao_destino text,
  -- {vigilancia|familia|medico: {quando, meio, quem}}
  comunicacoes jsonb not null default '{}',
  medidas text,
  registro_id uuid references public.registros_prontuario (id),
  criado_por uuid references public.perfis (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id),
  atualizado_em timestamptz,
  alerta_enviado_em timestamptz
);
create index eventos_sentinela_quando on public.eventos_sentinela (ocorrido_em desc);

create or replace function public.sentinela_da_intercorrencia() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'intercorrencia' and new.complementa_id is null and new.categoria in ('Queda com lesão', 'Tentativa de suicídio') then
    insert into public.eventos_sentinela (residente_id, tipo, ocorrido_em, descricao, registro_id, criado_por)
    values (new.residente_id, case new.categoria when 'Queda com lesão' then 'queda_lesao' else 'tentativa_suicidio' end,
      new.ocorrido_em, new.texto, new.id, new.registrado_por);
  end if;
  return new;
end $$;
create trigger registros_sentinela after insert on public.registros_prontuario
  for each row execute function public.sentinela_da_intercorrencia();

create or replace function public.sentinela_carimbo() returns trigger
language plpgsql as $$
begin
  new.atualizado_por := auth.uid();
  new.atualizado_em := now();
  -- O que veio da intercorrência não muda por aqui.
  new.residente_id := old.residente_id;
  new.registro_id := old.registro_id;
  new.criado_por := old.criado_por;
  new.criado_em := old.criado_em;
  return new;
end $$;
create trigger eventos_sentinela_carimbo before update on public.eventos_sentinela
  for each row when (old.alerta_enviado_em is not distinct from new.alerta_enviado_em)
  execute function public.sentinela_carimbo();

-- ---------------------------------------------------------------------------
-- Fechamento do mês (FORM-01)
-- ---------------------------------------------------------------------------
create table public.indicadores_mensais (
  mes date primary key check (extract(day from mes) = 1),
  residentes_dia15 smallint not null check (residentes_dia15 >= 0),
  obitos smallint not null default 0 check (obitos >= 0),
  diarreia smallint not null default 0 check (diarreia >= 0),
  escabiose smallint not null default 0 check (escabiose >= 0),
  desidratacao smallint not null default 0 check (desidratacao >= 0),
  lesao_pressao smallint not null default 0 check (lesao_pressao >= 0),
  desnutricao smallint not null default 0 check (desnutricao >= 0),
  quedas_lesao smallint not null default 0 check (quedas_lesao >= 0),
  tentativas_suicidio smallint not null default 0 check (tentativas_suicidio >= 0),
  todos_notificados boolean,
  observacao text,
  fechado_por uuid references public.perfis (id) default auth.uid(),
  fechado_em timestamptz not null default now(),
  enviado_em date,
  enviado_por text,
  protocolo text
);

-- Números sugeridos do mês, a partir do que o sistema já registra.
create or replace function public.indicadores_sugeridos(p_mes date)
returns table (
  residentes_dia15 int, obitos int, diarreia int, escabiose int, desidratacao int,
  lesao_pressao int, desnutricao int, quedas_lesao int, tentativas_suicidio int
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_15 date := v_ini + 14;
  v_ini_ts timestamptz := (v_ini::timestamp at time zone 'America/Sao_Paulo');
  v_fim_ts timestamptz := (v_fim::timestamp at time zone 'America/Sao_Paulo');
begin
  if not public.pode_indicadores() then
    raise exception 'Só a enfermeira RT ou o administrador vê os indicadores' using errcode = '42501';
  end if;
  return query
  with casos as (
    select g.categoria, count(distinct g.residente_id)::int as n
      from public.registros_prontuario g
     where g.tipo = 'intercorrencia' and g.complementa_id is null
       and g.ocorrido_em >= v_ini_ts and g.ocorrido_em < v_fim_ts
     group by g.categoria
  ),
  man as (
    select distinct on (a.residente_id) a.residente_id, a.classificacao
      from public.avaliacoes_man a
     where a.avaliado_em < v_fim
     order by a.residente_id, a.avaliado_em desc, a.criado_em desc
  ),
  presentes as (
    select r.id from public.residentes r
      left join public.residentes_ficha f on f.residente_id = r.id
     where coalesce(f.data_entrada, (r.criado_em at time zone 'America/Sao_Paulo')::date) <= v_15
       and ((r.saida_data is null and r.ativo) or r.saida_data > v_15)
  )
  select
    (select count(*)::int from presentes),
    (select count(*)::int from public.residentes r where r.saida_tipo = 'obito' and r.saida_data >= v_ini and r.saida_data < v_fim),
    coalesce((select n from casos where categoria = 'Diarreia'), 0),
    coalesce((select n from casos where categoria = 'Escabiose'), 0),
    coalesce((select n from casos where categoria = 'Desidratação'), 0),
    coalesce((select n from casos where categoria = 'Lesão por pressão'), 0),
    (select count(*)::int from man m join public.residentes r on r.id = m.residente_id
      where m.classificacao = 'desnutricao' and ((r.saida_data is null and r.ativo) or r.saida_data >= v_ini)),
    (select count(*)::int from public.eventos_sentinela e where e.tipo = 'queda_lesao' and e.ocorrido_em >= v_ini_ts and e.ocorrido_em < v_fim_ts),
    (select count(*)::int from public.eventos_sentinela e where e.tipo = 'tentativa_suicidio' and e.ocorrido_em >= v_ini_ts and e.ocorrido_em < v_fim_ts);
end $$;

-- ---------------------------------------------------------------------------
-- Avisos: evento sentinela (na hora) e mês sem fechar (dia 1 e dia 8, a partir das 8h).
-- ---------------------------------------------------------------------------
create or replace function public.alertas_indicadores_pendentes()
returns table (chave text, titulo text, corpo text, url text, perfil_id uuid)
language sql stable security definer set search_path = public as $$
  with quem as (select id from public.perfis where ativo and (papel = 'admin' or aprova_receitas)),
  hoje as (select (now() at time zone 'America/Sao_Paulo') as t),
  anterior as (select (date_trunc('month', h.t) - interval '1 month')::date as mes, h.t from hoje h)
  select 'sent-' || e.id::text,
         case e.tipo when 'queda_lesao' then 'Evento sentinela: queda com lesão' else 'Evento sentinela: tentativa de suicídio' end,
         r.nome || '. Notificar a vigilância sanitária imediatamente (RDC 502, art. 55).',
         '/indicadores/sentinela/' || e.id::text, q.id
    from public.eventos_sentinela e
    join public.residentes r on r.id = e.residente_id
    cross join quem q
   where e.alerta_enviado_em is null and e.criado_em > now() - interval '2 days'
  union all
  select 'ind-' || to_char(a.mes, 'YYYY-MM') || '-d' || extract(day from a.t)::int,
         'Indicadores de ' || to_char(a.mes, 'MM/YYYY') || ' sem fechar',
         'Feche no sistema e lance no sistema estadual até o dia 10.',
         '/indicadores/' || to_char(a.mes, 'YYYY-MM'), q.id
    from anterior a cross join quem q
   where extract(day from a.t) in (1, 8) and a.t::time >= '08:00'
     and not exists (select 1 from public.indicadores_mensais m where m.mes = a.mes)
     and not exists (select 1 from public.cuidados_avisos v where v.chave = 'ind-' || to_char(a.mes, 'YYYY-MM') || '-d' || extract(day from a.t)::int)
$$;

create or replace function public.marcar_alertas_indicadores(p_chaves text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.eventos_sentinela set alerta_enviado_em = now()
   where 'sent-' || id::text = any (p_chaves) and alerta_enviado_em is null;
  insert into public.cuidados_avisos (chave) select c from unnest(p_chaves) c where c like 'ind-%' on conflict do nothing;
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.eventos_sentinela enable row level security;
alter table public.indicadores_mensais enable row level security;
create policy sentinela_ver on public.eventos_sentinela for select to authenticated using (public.pode_indicadores());
create policy sentinela_editar on public.eventos_sentinela for update to authenticated
  using (public.pode_indicadores()) with check (public.pode_indicadores());
create policy sentinela_criar on public.eventos_sentinela for insert to authenticated
  with check (public.pode_indicadores() and criado_por = auth.uid());
create policy indicadores_tudo on public.indicadores_mensais for all to authenticated
  using (public.pode_indicadores()) with check (public.pode_indicadores());

grant select, insert, update on public.eventos_sentinela to authenticated;
grant select, insert, update on public.indicadores_mensais to authenticated;
grant all on public.eventos_sentinela, public.indicadores_mensais to service_role;
revoke execute on function public.alertas_indicadores_pendentes(), public.marcar_alertas_indicadores(text[]),
  public.sentinela_da_intercorrencia() from public, anon, authenticated;
grant execute on function public.alertas_indicadores_pendentes(), public.marcar_alertas_indicadores(text[]) to service_role;
grant execute on function public.indicadores_sugeridos(date), public.pode_indicadores() to authenticated, service_role;
