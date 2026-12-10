-- Agenda: visitas de familiares e consultas/exames dos residentes.
-- Cada agendamento pode gerar tarefas automáticas para a equipe (preparar o residente,
-- acompanhar a consulta). Se o agendamento muda ou é cancelado, as tarefas ainda não
-- realizadas são refeitas ou removidas.

create type public.status_visita as enum ('agendada', 'realizada', 'cancelada', 'faltou');
create type public.tipo_consulta as enum ('consulta', 'exame', 'dentista', 'fisioterapia', 'outro');
create type public.local_consulta as enum ('externa', 'na_ilpi');
create type public.status_consulta as enum ('agendada', 'realizada', 'remarcada', 'cancelada');

-- Configuração única da agenda (uma linha só).
create table public.config_agenda (
  id boolean primary key default true check (id),
  visita_inicio time not null default '09:00',
  visita_fim time not null default '17:00',
  visita_duracao_min integer not null default 60 check (visita_duracao_min between 15 and 480),
  visita_intervalo_min integer not null default 30 check (visita_intervalo_min between 15 and 240),
  visita_max_simultaneas integer not null default 3 check (visita_max_simultaneas between 1 and 50),
  visita_dias smallint[] not null default '{0,1,2,3,4,5,6}',
  area_preparo_visita_id uuid references public.areas (id),
  area_consultas_id uuid references public.areas (id),
  constraint visita_janela check (visita_fim > visita_inicio)
);
insert into public.config_agenda default values;

create table public.visitas (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  visitante_nome text not null check (length(trim(visitante_nome)) > 0),
  parentesco text,
  telefone text,
  qtd_pessoas smallint not null default 1 check (qtd_pessoas between 1 and 20),
  inicio timestamptz not null,
  fim timestamptz not null,
  status public.status_visita not null default 'agendada',
  observacoes text,
  chegada_em timestamptz,
  saida_em timestamptz,
  criado_por uuid references public.perfis (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint visita_periodo check (fim > inicio)
);
create index visitas_inicio_idx on public.visitas (inicio);

create table public.consultas (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  tipo public.tipo_consulta not null default 'consulta',
  descricao text not null check (length(trim(descricao)) > 0), -- ex.: Cardiologista, Hemograma
  profissional text,
  local_tipo public.local_consulta not null default 'externa',
  endereco text,
  data_hora timestamptz not null,
  saida_em timestamptz, -- externa: horário de sair da ILPI
  acompanhante_id uuid references public.perfis (id),
  transporte text,
  preparo text, -- ex.: jejum de 8 horas, levar exames anteriores
  preparo_em timestamptz, -- quando a equipe deve iniciar o preparo
  status public.status_consulta not null default 'agendada',
  resultado text,
  criado_por uuid references public.perfis (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index consultas_data_idx on public.consultas (data_hora);

create table public.consulta_anexos (
  id uuid primary key default gen_random_uuid(),
  consulta_id uuid not null references public.consultas (id),
  caminho text not null unique,
  descricao text,
  enviado_por uuid references public.perfis (id),
  criado_em timestamptz not null default now()
);

alter table public.tarefas add column visita_id uuid references public.visitas (id);
alter table public.tarefas add column consulta_id uuid references public.consultas (id);
create index tarefas_visita_idx on public.tarefas (visita_id);
create index tarefas_consulta_idx on public.tarefas (consulta_id);

create trigger visitas_atualizado before update on public.visitas
  for each row execute function public.tocar_atualizado_em();
create trigger consultas_atualizado before update on public.consultas
  for each row execute function public.tocar_atualizado_em();

-- ---------------------------------------------------------------------------
-- Tarefas automáticas
-- ---------------------------------------------------------------------------

-- Remove tarefas automáticas ainda não feitas (sem nenhum registro da equipe).
create or replace function public.remover_tarefas_pendentes(p_visita uuid, p_consulta uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.tarefas t
  where ((p_visita is not null and t.visita_id = p_visita) or (p_consulta is not null and t.consulta_id = p_consulta))
    and t.status = 'pendente'
    and not exists (select 1 from public.execucoes e where e.tarefa_id = t.id);
$$;

create or replace function public.sincronizar_tarefas_visita() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_area uuid;
  v_nome text;
begin
  perform public.remover_tarefas_pendentes(new.id, null);
  if new.status <> 'agendada' then
    return new;
  end if;
  select area_preparo_visita_id into v_area from public.config_agenda;
  if v_area is null then
    return new;
  end if;
  -- Só cria se não existir tarefa já feita para esta visita.
  if exists (select 1 from public.tarefas where visita_id = new.id) then
    return new;
  end if;
  select nome into v_nome from public.residentes where id = new.residente_id;
  insert into public.tarefas (titulo, instrucoes, area_id, residente_id, prazo, tolerancia_min, exige_foto, visita_id, criado_por)
  values (
    'Preparar ' || v_nome || ' para visita',
    'Visita de ' || new.visitante_nome || coalesce(' (' || new.parentesco || ')', '') ||
      ' às ' || to_char(new.inicio at time zone 'America/Sao_Paulo', 'HH24:MI') || '.',
    v_area, new.residente_id, new.inicio - interval '30 minutes', 30, 'nenhuma', new.id, new.criado_por
  );
  return new;
end $$;

create trigger visitas_tarefas after insert or update of inicio, status, residente_id on public.visitas
  for each row execute function public.sincronizar_tarefas_visita();

create or replace function public.sincronizar_tarefas_consulta() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_area uuid;
  v_nome text;
  v_rotulo text;
  v_quando text;
begin
  perform public.remover_tarefas_pendentes(null, new.id);
  if new.status <> 'agendada' then
    return new;
  end if;
  select area_consultas_id into v_area from public.config_agenda;
  -- Sem área configurada, usa a área de quem acompanha.
  if v_area is null and new.acompanhante_id is not null then
    select area_id into v_area from public.perfis where id = new.acompanhante_id;
  end if;
  if v_area is null or exists (select 1 from public.tarefas where consulta_id = new.id) then
    return new;
  end if;

  select nome into v_nome from public.residentes where id = new.residente_id;
  v_rotulo := initcap(new.tipo::text) || ' (' || new.descricao || ')';
  v_quando := to_char(new.data_hora at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI');

  if new.preparo is not null and new.preparo_em is not null then
    insert into public.tarefas (titulo, instrucoes, area_id, responsavel_id, residente_id, prazo, tolerancia_min,
                                exige_foto, consulta_id, criado_por)
    values ('Preparo de ' || v_nome || ' para ' || lower(v_rotulo),
            new.preparo || E'\n' || initcap(new.tipo::text) || ' em ' || v_quando || '.',
            v_area, new.acompanhante_id, new.residente_id, new.preparo_em, 60, 'nenhuma', new.id, new.criado_por);
  end if;

  insert into public.tarefas (titulo, instrucoes, area_id, responsavel_id, residente_id, local, prazo, tolerancia_min,
                              exige_foto, consulta_id, criado_por)
  values (
    case when new.local_tipo = 'externa' then 'Acompanhar ' || v_nome || ': ' || lower(v_rotulo)
         else 'Levar ' || v_nome || ' para ' || lower(v_rotulo) || ' na ILPI' end,
    concat_ws(E'\n',
      initcap(new.tipo::text) || ' às ' || to_char(new.data_hora at time zone 'America/Sao_Paulo', 'HH24:MI') || '.',
      'Profissional: ' || new.profissional,
      'Endereço: ' || new.endereco,
      'Transporte: ' || new.transporte,
      'Preparo: ' || new.preparo),
    v_area, new.acompanhante_id, new.residente_id, new.endereco,
    case when new.local_tipo = 'externa' then coalesce(new.saida_em, new.data_hora - interval '1 hour')
         else new.data_hora - interval '15 minutes' end,
    60, 'nenhuma', new.id, new.criado_por
  );
  return new;
end $$;

create trigger consultas_tarefas after insert or update of data_hora, saida_em, preparo, preparo_em, status,
  acompanhante_id, residente_id, local_tipo on public.consultas
  for each row execute function public.sincronizar_tarefas_consulta();

-- Chegada e saída do visitante: qualquer pessoa da equipe pode registrar (portaria).
create or replace function public.registrar_presenca_visita(p_visita uuid, p_evento text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.meu_papel() is null then
    raise exception 'Usuário sem perfil ativo' using errcode = '42501';
  end if;
  if p_evento = 'chegada' then
    update public.visitas set chegada_em = coalesce(chegada_em, now()), status = 'realizada'
    where id = p_visita and status in ('agendada', 'realizada');
  elsif p_evento = 'saida' then
    update public.visitas set saida_em = now() where id = p_visita and chegada_em is not null;
  else
    raise exception 'Evento inválido' using errcode = 'P0001';
  end if;
  if not found then
    raise exception 'Visita não encontrada ou cancelada' using errcode = 'P0001';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------
alter table public.config_agenda enable row level security;
alter table public.visitas enable row level security;
alter table public.consultas enable row level security;
alter table public.consulta_anexos enable row level security;

create policy config_agenda_ler on public.config_agenda for select to authenticated
  using (public.meu_papel() is not null);
create policy config_agenda_admin on public.config_agenda for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- Toda a equipe vê a agenda (para saber quem recebe visita ou sai para consulta).
create policy visitas_ler on public.visitas for select to authenticated using (public.meu_papel() is not null);
create policy visitas_gestor on public.visitas for all to authenticated
  using (public.eh_gestor()) with check (public.eh_gestor());

create policy consultas_ler on public.consultas for select to authenticated using (public.meu_papel() is not null);
create policy consultas_gestor on public.consultas for all to authenticated
  using (public.eh_gestor()) with check (public.eh_gestor());

-- Anexos (pedidos, receitas, resultados) só para gestores; não podem ser apagados.
create policy anexos_ler on public.consulta_anexos for select to authenticated using (public.eh_gestor());
create policy anexos_criar on public.consulta_anexos for insert to authenticated with check (public.eh_gestor());

grant select, insert, update, delete on public.config_agenda, public.visitas, public.consultas, public.consulta_anexos
  to authenticated;
grant all on public.config_agenda, public.visitas, public.consultas, public.consulta_anexos to service_role;
revoke execute on function public.registrar_presenca_visita(uuid, text) from public, anon;
grant execute on function public.registrar_presenca_visita(uuid, text) to authenticated;
revoke execute on function public.remover_tarefas_pendentes(uuid, uuid) from public, anon, authenticated;

-- Bucket privado para documentos das consultas.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy documentos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.eh_gestor());
create policy documentos_ver on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and public.eh_gestor());
