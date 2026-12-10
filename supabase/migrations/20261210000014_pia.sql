-- PIA (Plano Individual de Atendimento): revisões a cada 3 meses ou quando necessário.
-- O documento é montado na hora com a ficha de admissão, as avaliações e o prontuário;
-- aqui fica só o registro de cada revisão (quem participou e quando vence a próxima).

alter table public.config_instituicao add column responsavel_tecnico text;

create table public.pia_revisoes (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  revisado_em date not null default (now() at time zone 'America/Sao_Paulo')::date,
  motivo text not null default 'trimestral' check (motivo in ('admissao', 'trimestral', 'mudanca')),
  proxima_revisao date not null,
  participantes text,
  observacao text,
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now(),
  constraint proxima_depois check (proxima_revisao > revisado_em)
);
create index pia_revisoes_residente on public.pia_revisoes (residente_id, revisado_em desc, criado_em desc);

alter table public.pia_revisoes enable row level security;
create policy pia_ver on public.pia_revisoes for select to authenticated using (public.pode_editar_ficha());
create policy pia_criar on public.pia_revisoes for insert to authenticated
  with check (public.pode_editar_ficha() and registrado_por = auth.uid());
grant select, insert on public.pia_revisoes to authenticated;
grant all on public.pia_revisoes to service_role;
