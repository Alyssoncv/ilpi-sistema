-- Fase 3, parte 4: vacinação dos residentes (RDC 502/2021, art. 39: a ILPI comprova a
-- vacinação quando solicitada). Uma linha por dose aplicada, recusa ou contraindicação,
-- e a data em que a caderneta foi conferida. Esquemas e intervalos seguem a UBS/PNI.

create table public.vacinas_registros (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  vacina text not null check (vacina in ('influenza', 'covid', 'pneumococica', 'dt', 'hepatite_b', 'outra')),
  outra_nome text,
  situacao text not null default 'aplicada' check (situacao in ('aplicada', 'recusa', 'contraindicacao')),
  data date not null,
  dose text,
  lote text,
  local text,
  observacao text,
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now(),
  constraint outra_tem_nome check (vacina <> 'outra' or length(trim(coalesce(outra_nome, ''))) > 0),
  constraint data_nao_futura check (data <= (now() at time zone 'America/Sao_Paulo')::date + 1)
);
create index vacinas_residente on public.vacinas_registros (residente_id, vacina, data desc);

create table public.vacinas_caderneta (
  residente_id uuid primary key references public.residentes (id),
  conferida_em date not null,
  conferida_por uuid references public.perfis (id) default auth.uid()
);
create or replace function public.caderneta_carimbo() returns trigger
language plpgsql as $$
begin
  new.conferida_por := auth.uid();
  return new;
end $$;
create trigger vacinas_caderneta_carimbo before insert or update on public.vacinas_caderneta
  for each row execute function public.caderneta_carimbo();

alter table public.vacinas_registros enable row level security;
alter table public.vacinas_caderneta enable row level security;
create policy vacinas_ver on public.vacinas_registros for select to authenticated
  using (public.pode_ver_prontuario() or public.pode_editar_ficha());
create policy vacinas_criar on public.vacinas_registros for insert to authenticated
  with check (public.pode_editar_ficha() and registrado_por = auth.uid());
-- Lançamento errado pode ser apagado no mesmo dia por quem lançou.
create policy vacinas_apagar on public.vacinas_registros for delete to authenticated
  using (registrado_por = auth.uid() and criado_em > now() - interval '24 hours');
create policy caderneta_ver on public.vacinas_caderneta for select to authenticated
  using (public.pode_ver_prontuario() or public.pode_editar_ficha());
create policy caderneta_editar on public.vacinas_caderneta for all to authenticated
  using (public.pode_editar_ficha()) with check (public.pode_editar_ficha());

grant select, insert, delete on public.vacinas_registros to authenticated;
grant select, insert, update on public.vacinas_caderneta to authenticated;
grant all on public.vacinas_registros, public.vacinas_caderneta to service_role;
