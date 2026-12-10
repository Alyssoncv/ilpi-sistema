-- Fase 3, parte 6a: PAIS, Plano de Atenção Integral à Saúde (RDC 502/2021, arts. 36 a 38).
-- Elaborado a cada 2 anos com o gestor local de saúde; avaliado todo ano (acesso, resolubilidade, humanização).
-- O perfil, as patologias e os indicadores vêm do sistema; o resto a enfermeira RT ou o admin preenche.

-- Recursos de saúde por residente (seção 5) e perfil (seção 2).
-- (médico responsável e UBS já estão na ficha: medico_responsavel, unidade_saude)
alter table public.residentes_ficha add column hospital_referencia text;
alter table public.residentes_ficha add column outros_servicos text;
alter table public.residentes_ficha add column cuidados_paliativos boolean not null default false;

create table public.pais_planos (
  id uuid primary key default gen_random_uuid(),
  versao text not null check (length(trim(versao)) > 0),
  descricao text,
  vigencia_inicio date not null,
  vigencia_fim date not null,
  -- {orgao, contato, pactuacoes}
  articulacao jsonb not null default '{}',
  -- [{nivel, servico, tipo, contato, como}]
  rede jsonb not null default '[]',
  -- {id_da_condicao: cuidado previsto}
  cuidados jsonb not null default '{}',
  outras_condicoes text,
  -- [{meta, medida, prazo, responsavel}]
  metas jsonb not null default '[]',
  criado_por uuid references public.perfis (id) default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id),
  atualizado_em timestamptz,
  check (vigencia_fim > vigencia_inicio)
);

create table public.pais_avaliacoes (
  plano_id uuid not null references public.pais_planos (id) on delete cascade,
  ano smallint not null check (ano between 2020 and 2100),
  -- {evidencia, resultado, acao} para cada critério
  acesso jsonb not null default '{}',
  resolubilidade jsonb not null default '{}',
  humanizacao jsonb not null default '{}',
  avaliado_em date not null default (now() at time zone 'America/Sao_Paulo')::date,
  registrado_por uuid references public.perfis (id) default auth.uid(),
  primary key (plano_id, ano)
);

create or replace function public.pais_carimbo() returns trigger
language plpgsql as $$
begin
  new.atualizado_por := auth.uid();
  new.atualizado_em := now();
  new.criado_por := old.criado_por;
  new.criado_em := old.criado_em;
  return new;
end $$;
create trigger pais_planos_carimbo before update on public.pais_planos
  for each row execute function public.pais_carimbo();

alter table public.pais_planos enable row level security;
alter table public.pais_avaliacoes enable row level security;
-- Gestores e a enfermeira leem; só a enfermeira RT e o admin escrevem.
create policy pais_ver on public.pais_planos for select to authenticated using (public.pode_editar_ficha());
create policy pais_criar on public.pais_planos for insert to authenticated with check (public.pode_indicadores());
create policy pais_editar on public.pais_planos for update to authenticated using (public.pode_indicadores()) with check (public.pode_indicadores());
create policy pais_aval_ver on public.pais_avaliacoes for select to authenticated using (public.pode_editar_ficha());
create policy pais_aval_criar on public.pais_avaliacoes for insert to authenticated with check (public.pode_indicadores());
create policy pais_aval_editar on public.pais_avaliacoes for update to authenticated using (public.pode_indicadores()) with check (public.pode_indicadores());

grant select, insert, update on public.pais_planos, public.pais_avaliacoes to authenticated;
grant all on public.pais_planos, public.pais_avaliacoes to service_role;
