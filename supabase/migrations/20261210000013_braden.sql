-- Risco de lesão por pressão: Escala de Braden (PAIS da ILPI, POP-04).
-- Na admissão, toda semana nos acamados ou cadeirantes, a cada 15 dias nos graus II e III,
-- e na mudança clínica. Mesmas regras de acesso da Escala de Morse.

create table public.avaliacoes_braden (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  avaliado_em date not null default (now() at time zone 'America/Sao_Paulo')::date,
  motivo text not null default 'rotina' check (motivo in ('admissao', 'rotina', 'mudanca_clinica')),
  respostas jsonb not null default '{}',
  pontos smallint not null check (pontos between 6 and 23),
  risco text not null check (risco in ('sem_risco', 'baixo', 'moderado', 'alto', 'muito_alto')),
  observacao text,
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now(),
  constraint risco_confere check (risco = case
    when pontos <= 9 then 'muito_alto' when pontos <= 12 then 'alto' when pontos <= 14 then 'moderado'
    when pontos <= 18 then 'baixo' else 'sem_risco' end)
);
create index avaliacoes_braden_residente on public.avaliacoes_braden (residente_id, avaliado_em desc, criado_em desc);

alter table public.avaliacoes_braden enable row level security;
create policy braden_ver on public.avaliacoes_braden for select to authenticated
  using (public.pode_ver_prontuario() or public.pode_editar_ficha());
create policy braden_criar on public.avaliacoes_braden for insert to authenticated
  with check (public.pode_editar_ficha() and registrado_por = auth.uid());
grant select, insert on public.avaliacoes_braden to authenticated;
grant all on public.avaliacoes_braden to service_role;
