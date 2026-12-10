-- Fase 3, parte 1: ficha de admissão completa (cadastro, anamnese e dados do PIA),
-- familiares e avaliação do grau de dependência (ABVD, RDC 502 art. 3º IV).
--
-- Regras:
--   * Ficha e familiares têm dados sociais e financeiros (renda, curatela, quem paga):
--     só gestores e a enfermeira/RT (aprova receitas) leem e editam.
--   * A avaliação de dependência é registro de saúde: só inserção, nunca alterada.
--     Quem vê o prontuário lê; gestores e enfermeira registram.
--   * A avaliação mais recente define o grau do residente (residentes.grau_dependencia).
--   * Escala de Morse (risco de queda): mesmas regras da avaliação de dependência.

set check_function_bodies = off;

create or replace function public.pode_editar_ficha() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_gestor() or public.pode_aprovar_receita()
$$;

-- ---------------------------------------------------------------------------
-- Ficha de admissão (uma por residente)
-- ---------------------------------------------------------------------------
create table public.residentes_ficha (
  residente_id uuid primary key references public.residentes (id),
  data_entrada date,
  sexo text check (sexo in ('F', 'M')),
  documento text,
  estado_civil text check (estado_civil in ('casado', 'solteiro', 'viuvo', 'divorciado', 'outro')),
  endereco_anterior text,
  conjuge_nome text,
  conjuge_situacao text,
  num_filhos smallint check (num_filhos between 0 and 30),
  motivo_moradia text,
  -- Representação legal: vazio = o próprio idoso.
  representante_legal text,
  curatelado boolean not null default false,
  curador_nome text,
  -- Renda: aposentadoria, pensao, bpc, trabalho, nenhum.
  renda text[] not null default '{}',
  renda_trabalho text,
  administra_recursos text check (administra_recursos in ('sozinho', 'com_auxilio', 'nao')),
  quem_administra text,
  procuracao_nome text,
  -- Quem paga a ILPI: proprio, familia, governo, outros, nao_pago.
  manutencao_paga_por text[] not null default '{}',
  valor_manutencao numeric(10, 2) check (valor_manutencao >= 0),
  habitos text,
  preferencias text,
  escolaridade text,
  profissao text,
  religiao text,
  medico_responsavel text,
  unidade_saude text,
  possui_laudo boolean,
  autonomia_cognitiva text check (autonomia_cognitiva in ('sem_comprometimento', 'com_comprometimento')),
  necessita_auxilio text[] not null default '{}', -- alimentacao, mobilidade, higiene, outras
  necessita_auxilio_outras text,
  historico text,          -- breve histórico / hábitos pregressos
  historico_atual text,    -- como está o idoso agora
  anamnese jsonb not null default '{}',
  -- Relações familiares (PIA)
  relacao_familia_com_idoso text,
  relacao_idoso_com_familia text,
  visao_equipe text,
  intervencoes_vinculos text,
  atividades_propostas jsonb not null default '[]', -- [{atividade, frequencia, objetivo}]
  atualizado_por uuid references public.perfis (id) default auth.uid(),
  atualizado_em timestamptz not null default now()
);

create or replace function public.ficha_carimbo() returns trigger
language plpgsql as $$
begin
  new.atualizado_por := auth.uid();
  new.atualizado_em := now();
  return new;
end $$;
create trigger residentes_ficha_carimbo before insert or update on public.residentes_ficha
  for each row execute function public.ficha_carimbo();

create table public.residentes_familiares (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  ordem smallint not null default 1,
  nome text not null check (length(trim(nome)) > 0),
  parentesco text,
  telefone text,
  endereco text,
  impedido_visita boolean not null default false,
  motivo_impedimento text
);
create index residentes_familiares_residente on public.residentes_familiares (residente_id, ordem);

-- ---------------------------------------------------------------------------
-- Avaliação do grau de dependência
-- ---------------------------------------------------------------------------
create table public.avaliacoes_dependencia (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  avaliado_em date not null default (now() at time zone 'America/Sao_Paulo')::date,
  respostas jsonb not null default '{}',      -- uma resposta por ABVD
  comprometimento_cognitivo boolean not null default false,
  grau_sugerido smallint check (grau_sugerido between 1 and 3),
  grau smallint not null check (grau between 1 and 3),
  justificativa text,
  cuidados_enfermagem text,
  dispositivos text,
  frequencia_decubito text,
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now()
);
create index avaliacoes_dependencia_residente on public.avaliacoes_dependencia (residente_id, avaliado_em desc, criado_em desc);

-- A avaliação mais recente vira o grau do residente.
create or replace function public.aplicar_grau_dependencia() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.residentes r set grau_dependencia = (
    select a.grau from public.avaliacoes_dependencia a
    where a.residente_id = new.residente_id
    order by a.avaliado_em desc, a.criado_em desc limit 1)
  where r.id = new.residente_id;
  return new;
end $$;
create trigger avaliacoes_dependencia_grau after insert on public.avaliacoes_dependencia
  for each row execute function public.aplicar_grau_dependencia();

-- ---------------------------------------------------------------------------
-- Risco de queda: Escala de Morse (na admissão, a cada 30 dias e depois de queda)
-- ---------------------------------------------------------------------------
create table public.avaliacoes_morse (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  avaliado_em date not null default (now() at time zone 'America/Sao_Paulo')::date,
  motivo text not null default 'rotina' check (motivo in ('admissao', 'rotina', 'apos_queda')),
  respostas jsonb not null default '{}',
  pontos smallint not null check (pontos between 0 and 125),
  risco text not null check (risco in ('baixo', 'moderado', 'alto')),
  observacao text,
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now(),
  constraint risco_confere check (risco = case when pontos >= 45 then 'alto' when pontos >= 25 then 'moderado' else 'baixo' end)
);
create index avaliacoes_morse_residente on public.avaliacoes_morse (residente_id, avaliado_em desc, criado_em desc);

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.residentes_ficha enable row level security;
alter table public.residentes_familiares enable row level security;
alter table public.avaliacoes_dependencia enable row level security;
alter table public.avaliacoes_morse enable row level security;

create policy ficha_tudo on public.residentes_ficha for all to authenticated
  using (public.pode_editar_ficha()) with check (public.pode_editar_ficha());
create policy familiares_tudo on public.residentes_familiares for all to authenticated
  using (public.pode_editar_ficha()) with check (public.pode_editar_ficha());
create policy dependencia_ver on public.avaliacoes_dependencia for select to authenticated
  using (public.pode_ver_prontuario() or public.pode_editar_ficha());
create policy dependencia_criar on public.avaliacoes_dependencia for insert to authenticated
  with check (public.pode_editar_ficha() and registrado_por = auth.uid());

grant select, insert, update on public.residentes_ficha to authenticated;
grant select, insert, update, delete on public.residentes_familiares to authenticated;
create policy morse_ver on public.avaliacoes_morse for select to authenticated
  using (public.pode_ver_prontuario() or public.pode_editar_ficha());
create policy morse_criar on public.avaliacoes_morse for insert to authenticated
  with check (public.pode_editar_ficha() and registrado_por = auth.uid());

grant select, insert on public.avaliacoes_dependencia, public.avaliacoes_morse to authenticated;
grant all on public.residentes_ficha, public.residentes_familiares, public.avaliacoes_dependencia, public.avaliacoes_morse to service_role;
revoke execute on function public.aplicar_grau_dependencia(), public.ficha_carimbo() from public, anon;
grant execute on function public.pode_editar_ficha() to authenticated, service_role;
