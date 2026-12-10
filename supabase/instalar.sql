-- Instalação completa do banco (gerado automaticamente).

-- ===== supabase/migrations/20261209000001_fase1_tarefas.sql =====
-- Fase 1: equipe, áreas, residentes e tarefas com foto de evidência.
--
-- Princípios:
--   * Cada colaborador tem login próprio (auth.users) e um perfil em public.perfis.
--   * Execuções, evidências e conferências são somente inserção: ninguém edita nem apaga.
--     Uma correção é sempre um novo registro.
--   * Clientes não alteram tarefas diretamente: usam as funções registrar_execucao e
--     conferir_tarefa, que validam permissão, estado e evidências.

set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.papel as enum ('admin', 'supervisor', 'colaborador');
create type public.turno as enum ('diurno', 'noturno');
create type public.recorrencia as enum ('diaria', 'semanal', 'unica');
create type public.exigencia_foto as enum ('nenhuma', 'uma', 'antes_depois');
create type public.status_tarefa as enum ('pendente', 'realizada', 'nao_realizada', 'aprovada', 'devolvida');
create type public.resultado_execucao as enum ('realizada', 'nao_realizada');
create type public.decisao_conferencia as enum ('aprovada', 'devolvida');
create type public.tipo_evidencia as enum ('unica', 'antes', 'depois');

-- ---------------------------------------------------------------------------
-- Cadastros
-- ---------------------------------------------------------------------------
create table public.areas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) > 0),
  ativa boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.perfis (
  id uuid primary key references auth.users (id) on delete restrict,
  nome text not null check (length(trim(nome)) > 0),
  usuario text not null unique check (usuario ~ '^[a-z0-9._-]{3,40}$'),
  papel public.papel not null default 'colaborador',
  area_id uuid references public.areas (id),
  turno public.turno,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.residentes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  data_nascimento date,
  quarto text,
  grau_dependencia smallint check (grau_dependencia between 1 and 3),
  alergias text,
  responsavel_nome text,
  responsavel_telefone text,
  autoriza_foto boolean not null default false,
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Modelos de tarefa (o que se repete) e tarefas (cada ocorrência no dia)
-- ---------------------------------------------------------------------------
create table public.modelos_tarefa (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(trim(titulo)) > 0),
  instrucoes text,
  area_id uuid not null references public.areas (id),
  turno public.turno,
  responsavel_id uuid references public.perfis (id),
  residente_id uuid references public.residentes (id),
  local text,
  recorrencia public.recorrencia not null default 'diaria',
  dias_semana smallint[] not null default '{}',
  data_unica date,
  horarios time[] not null check (cardinality(horarios) > 0),
  tolerancia_min integer not null default 60 check (tolerancia_min between 0 and 1440),
  exige_foto public.exigencia_foto not null default 'uma',
  ativo boolean not null default true,
  criado_por uuid references public.perfis (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint dias_semana_validos check (dias_semana <@ array[0,1,2,3,4,5,6]::smallint[]),
  constraint semanal_tem_dias check (recorrencia <> 'semanal' or cardinality(dias_semana) > 0),
  constraint unica_tem_data check (recorrencia <> 'unica' or data_unica is not null)
);

create table public.tarefas (
  id uuid primary key default gen_random_uuid(),
  modelo_id uuid references public.modelos_tarefa (id),
  titulo text not null,
  instrucoes text,
  area_id uuid not null references public.areas (id),
  turno public.turno,
  responsavel_id uuid references public.perfis (id),
  residente_id uuid references public.residentes (id),
  local text,
  prazo timestamptz not null,
  tolerancia_min integer not null default 60,
  exige_foto public.exigencia_foto not null default 'uma',
  status public.status_tarefa not null default 'pendente',
  criado_por uuid references public.perfis (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (modelo_id, prazo)
);

create index tarefas_prazo_idx on public.tarefas (prazo);
create index tarefas_area_prazo_idx on public.tarefas (area_id, prazo);
create index tarefas_status_idx on public.tarefas (status);

-- Registros somente de inserção ---------------------------------------------
create table public.execucoes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique, -- gerado no celular; torna o envio offline idempotente
  tarefa_id uuid not null references public.tarefas (id),
  executado_por uuid not null references public.perfis (id),
  resultado public.resultado_execucao not null,
  observacao text,
  executado_em timestamptz not null, -- hora informada pelo celular (pode ter sido offline)
  registrado_em timestamptz not null default now(), -- hora em que chegou ao servidor
  constraint motivo_obrigatorio check (resultado <> 'nao_realizada' or length(trim(coalesce(observacao, ''))) > 0)
);
create index execucoes_tarefa_idx on public.execucoes (tarefa_id);

create table public.evidencias (
  id uuid primary key default gen_random_uuid(),
  execucao_id uuid not null references public.execucoes (id),
  tarefa_id uuid not null references public.tarefas (id),
  caminho text not null unique,
  tipo public.tipo_evidencia not null default 'unica',
  criado_em timestamptz not null default now()
);
create index evidencias_execucao_idx on public.evidencias (execucao_id);

create table public.conferencias (
  id uuid primary key default gen_random_uuid(),
  tarefa_id uuid not null references public.tarefas (id),
  execucao_id uuid not null references public.execucoes (id),
  conferido_por uuid not null references public.perfis (id),
  decisao public.decisao_conferencia not null,
  comentario text,
  criado_em timestamptz not null default now(),
  constraint comentario_ao_devolver check (decisao <> 'devolvida' or length(trim(coalesce(comentario, ''))) > 0)
);
create index conferencias_tarefa_idx on public.conferencias (tarefa_id);

-- ---------------------------------------------------------------------------
-- Funções de apoio
-- ---------------------------------------------------------------------------
create or replace function public.tocar_atualizado_em() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

create trigger perfis_atualizado before update on public.perfis
  for each row execute function public.tocar_atualizado_em();
create trigger residentes_atualizado before update on public.residentes
  for each row execute function public.tocar_atualizado_em();
create trigger modelos_atualizado before update on public.modelos_tarefa
  for each row execute function public.tocar_atualizado_em();
create trigger tarefas_atualizado before update on public.tarefas
  for each row execute function public.tocar_atualizado_em();

-- Papel do usuário logado (null se não tiver perfil ativo).
create or replace function public.meu_papel() returns public.papel
language sql stable security definer set search_path = public as $$
  select papel from public.perfis where id = auth.uid() and ativo
$$;

create or replace function public.eh_gestor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() in ('admin', 'supervisor'), false)
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() = 'admin', false)
$$;

-- Um colaborador vê a tarefa se ela é dele, ou se é da sua área e do seu turno
-- (ou sem turno) e não tem responsável definido. Gestores veem tudo.
create or replace function public.pode_ver_tarefa(p_tarefa_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when public.eh_gestor() then exists (select 1 from public.tarefas where id = p_tarefa_id)
    else exists (
      select 1
      from public.tarefas t
      join public.perfis p on p.id = auth.uid() and p.ativo
      where t.id = p_tarefa_id
        and (
          t.responsavel_id = p.id
          or (
            t.responsavel_id is null
            and t.area_id = p.area_id
            and (t.turno is null or p.turno is null or t.turno = p.turno)
          )
        )
    )
  end
$$;

-- Converte o primeiro segmento de um caminho de arquivo em uuid, sem erro se inválido.
create or replace function public.uuid_ou_nulo(p_texto text) returns uuid
language plpgsql immutable as $$
begin
  return p_texto::uuid;
exception when others then
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- Geração das tarefas do dia a partir dos modelos
-- ---------------------------------------------------------------------------
create or replace function public.gerar_tarefas(p_dia date) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_qtd integer;
begin
  -- Chamado pelo agendador (sem usuário) ou por um gestor.
  if auth.uid() is not null and not public.eh_gestor() then
    raise exception 'Apenas gestores podem gerar tarefas' using errcode = '42501';
  end if;

  insert into public.tarefas (
    modelo_id, titulo, instrucoes, area_id, turno, responsavel_id, residente_id, local,
    prazo, tolerancia_min, exige_foto, criado_por
  )
  select
    m.id, m.titulo, m.instrucoes, m.area_id, m.turno, m.responsavel_id, m.residente_id, m.local,
    (p_dia + h) at time zone 'America/Sao_Paulo',
    m.tolerancia_min, m.exige_foto, m.criado_por
  from public.modelos_tarefa m
  cross join lateral unnest(m.horarios) as h
  left join public.residentes r on r.id = m.residente_id
  where m.ativo
    and (m.residente_id is null or r.ativo)
    and case m.recorrencia
      when 'diaria' then true
      when 'semanal' then extract(dow from p_dia)::smallint = any (m.dias_semana)
      when 'unica' then m.data_unica = p_dia
    end
  on conflict (modelo_id, prazo) do nothing;

  get diagnostics v_qtd = row_count;
  return v_qtd;
end $$;

-- ---------------------------------------------------------------------------
-- Registro de execução (chamado pelo celular, inclusive ao sincronizar offline)
-- ---------------------------------------------------------------------------
create or replace function public.registrar_execucao(
  p_client_id uuid,
  p_tarefa_id uuid,
  p_resultado public.resultado_execucao,
  p_observacao text,
  p_fotos jsonb, -- [{"caminho": "<tarefa_id>/<arquivo>.jpg", "tipo": "unica|antes|depois"}]
  p_executado_em timestamptz
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_existente uuid;
  v_tarefa public.tarefas;
  v_execucao_id uuid;
  v_quando timestamptz;
  v_foto jsonb;
  v_qtd_fotos integer := coalesce(jsonb_array_length(p_fotos), 0);
begin
  if auth.uid() is null or public.meu_papel() is null then
    raise exception 'Usuário sem perfil ativo' using errcode = '42501';
  end if;

  -- Reenvio do mesmo registro (sincronização repetida): devolve o que já existe.
  select id into v_existente from public.execucoes where client_id = p_client_id;
  if v_existente is not null then
    return v_existente;
  end if;

  if not public.pode_ver_tarefa(p_tarefa_id) then
    raise exception 'Tarefa não encontrada' using errcode = '42501';
  end if;

  select * into v_tarefa from public.tarefas where id = p_tarefa_id for update;

  if v_tarefa.status not in ('pendente', 'devolvida') then
    raise exception 'Esta tarefa já foi registrada' using errcode = 'P0001';
  end if;

  if p_resultado = 'realizada' then
    if v_tarefa.exige_foto = 'uma' and v_qtd_fotos < 1 then
      raise exception 'Esta tarefa exige uma foto' using errcode = 'P0001';
    elsif v_tarefa.exige_foto = 'antes_depois' and v_qtd_fotos < 2 then
      raise exception 'Esta tarefa exige foto de antes e depois' using errcode = 'P0001';
    end if;
  elsif length(trim(coalesce(p_observacao, ''))) = 0 then
    raise exception 'Informe o motivo de não ter realizado' using errcode = 'P0001';
  end if;

  -- Hora do celular, limitada para não aceitar datas no futuro.
  v_quando := least(coalesce(p_executado_em, now()), now() + interval '5 minutes');

  insert into public.execucoes (client_id, tarefa_id, executado_por, resultado, observacao, executado_em)
  values (p_client_id, p_tarefa_id, auth.uid(), p_resultado, nullif(trim(p_observacao), ''), v_quando)
  returning id into v_execucao_id;

  for v_foto in select * from jsonb_array_elements(coalesce(p_fotos, '[]'::jsonb)) loop
    if split_part(v_foto ->> 'caminho', '/', 1) <> p_tarefa_id::text then
      raise exception 'Foto não pertence a esta tarefa' using errcode = 'P0001';
    end if;
    insert into public.evidencias (execucao_id, tarefa_id, caminho, tipo)
    values (v_execucao_id, p_tarefa_id, v_foto ->> 'caminho',
            coalesce((v_foto ->> 'tipo')::public.tipo_evidencia, 'unica'));
  end loop;

  update public.tarefas set status = p_resultado::text::public.status_tarefa where id = p_tarefa_id;

  return v_execucao_id;
end $$;

-- ---------------------------------------------------------------------------
-- Conferência pelo supervisor ou responsável técnico
-- ---------------------------------------------------------------------------
create or replace function public.conferir_tarefa(
  p_tarefa_id uuid,
  p_decisao public.decisao_conferencia,
  p_comentario text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_tarefa public.tarefas;
  v_execucao_id uuid;
  v_id uuid;
begin
  if not public.eh_gestor() then
    raise exception 'Apenas supervisores e administradores conferem tarefas' using errcode = '42501';
  end if;

  select * into v_tarefa from public.tarefas where id = p_tarefa_id for update;
  if v_tarefa.id is null then
    raise exception 'Tarefa não encontrada' using errcode = 'P0001';
  end if;
  if v_tarefa.status not in ('realizada', 'nao_realizada') then
    raise exception 'Só é possível conferir tarefas registradas' using errcode = 'P0001';
  end if;
  if p_decisao = 'devolvida' and length(trim(coalesce(p_comentario, ''))) = 0 then
    raise exception 'Explique o motivo da devolução' using errcode = 'P0001';
  end if;

  select id into v_execucao_id from public.execucoes
  where tarefa_id = p_tarefa_id order by registrado_em desc limit 1;

  insert into public.conferencias (tarefa_id, execucao_id, conferido_por, decisao, comentario)
  values (p_tarefa_id, v_execucao_id, auth.uid(), p_decisao, nullif(trim(p_comentario), ''))
  returning id into v_id;

  update public.tarefas set status = p_decisao::text::public.status_tarefa where id = p_tarefa_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Segurança: RLS
-- ---------------------------------------------------------------------------
alter table public.areas enable row level security;
alter table public.perfis enable row level security;
alter table public.residentes enable row level security;
alter table public.modelos_tarefa enable row level security;
alter table public.tarefas enable row level security;
alter table public.execucoes enable row level security;
alter table public.evidencias enable row level security;
alter table public.conferencias enable row level security;

create policy areas_ler on public.areas for select to authenticated
  using (public.meu_papel() is not null);
create policy areas_admin on public.areas for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy perfis_ler on public.perfis for select to authenticated
  using (id = auth.uid() or public.eh_gestor());
create policy perfis_admin on public.perfis for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy residentes_ler on public.residentes for select to authenticated
  using (public.meu_papel() is not null);
create policy residentes_gestor on public.residentes for all to authenticated
  using (public.eh_gestor()) with check (public.eh_gestor());

create policy modelos_gestor on public.modelos_tarefa for all to authenticated
  using (public.eh_gestor()) with check (public.eh_gestor());

create policy tarefas_ler on public.tarefas for select to authenticated
  using (public.pode_ver_tarefa(id));
-- Gestores podem criar tarefas avulsas; o status só muda pelas funções acima.
create policy tarefas_criar on public.tarefas for insert to authenticated
  with check (public.eh_gestor() and status = 'pendente');

create policy execucoes_ler on public.execucoes for select to authenticated
  using (public.pode_ver_tarefa(tarefa_id));
create policy evidencias_ler on public.evidencias for select to authenticated
  using (public.pode_ver_tarefa(tarefa_id));
create policy conferencias_ler on public.conferencias for select to authenticated
  using (public.pode_ver_tarefa(tarefa_id));
-- Sem políticas de insert/update/delete em execucoes, evidencias e conferencias:
-- só as funções registrar_execucao e conferir_tarefa gravam, e nada é apagado.

-- Defesa extra: impede update/delete mesmo para quem ignora RLS por engano.
create or replace function public.bloquear_alteracao() returns trigger
language plpgsql as $$
begin
  raise exception 'Registros de % não podem ser alterados nem apagados', tg_table_name
    using errcode = '42501';
end $$;

create trigger execucoes_imutaveis before update or delete on public.execucoes
  for each row execute function public.bloquear_alteracao();
create trigger evidencias_imutaveis before update or delete on public.evidencias
  for each row execute function public.bloquear_alteracao();
create trigger conferencias_imutaveis before update or delete on public.conferencias
  for each row execute function public.bloquear_alteracao();

-- Permissões das funções
revoke execute on function public.gerar_tarefas(date) from public, anon;
revoke execute on function public.registrar_execucao(uuid, uuid, public.resultado_execucao, text, jsonb, timestamptz) from public, anon;
revoke execute on function public.conferir_tarefa(uuid, public.decisao_conferencia, text) from public, anon;
grant execute on function public.gerar_tarefas(date) to authenticated;
grant execute on function public.registrar_execucao(uuid, uuid, public.resultado_execucao, text, jsonb, timestamptz) to authenticated;
grant execute on function public.conferir_tarefa(uuid, public.decisao_conferencia, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Fotos: bucket privado, somente inserção
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidencias', 'evidencias', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- O primeiro segmento do caminho é o id da tarefa: <tarefa_id>/<client_id>-<n>.jpg
create policy evidencias_enviar on storage.objects for insert to authenticated
  with check (
    bucket_id = 'evidencias'
    and public.pode_ver_tarefa(public.uuid_ou_nulo(split_part(name, '/', 1)))
  );
create policy evidencias_ver on storage.objects for select to authenticated
  using (
    bucket_id = 'evidencias'
    and public.pode_ver_tarefa(public.uuid_ou_nulo(split_part(name, '/', 1)))
  );
-- Sem update/delete: uma foto enviada não pode ser trocada nem apagada pelo app.

-- ===== supabase/migrations/20261209000002_agendamento.sql =====
-- Gera automaticamente as tarefas de hoje e de amanhã, todo dia às 00:05 (horário de Brasília).
-- Requer a extensão pg_cron (disponível no Supabase em Database > Extensions).
-- Gerar também o dia seguinte garante tarefas do turno da noite e cobre falhas pontuais;
-- gerar_tarefas ignora o que já existe.

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule(
      'gerar-tarefas-diarias',
      '5 3 * * *', -- 03:05 UTC = 00:05 em America/Sao_Paulo
      $job$
        select public.gerar_tarefas((now() at time zone 'America/Sao_Paulo')::date);
        select public.gerar_tarefas((now() at time zone 'America/Sao_Paulo')::date + 1);
      $job$
    );
  else
    raise notice 'pg_cron indisponível: agende public.gerar_tarefas manualmente.';
  end if;
end $$;

-- ===== supabase/migrations/20261210000003_permissoes.sql =====
-- Permissões explícitas. Projetos novos do Supabase podem não liberar as tabelas
-- automaticamente para a API. O acesso a cada linha continua controlado pelas regras (RLS).
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to authenticated, service_role;
-- Funções que não devem ser chamadas por visitantes sem login.
revoke execute on function public.gerar_tarefas(date) from anon;
revoke execute on function public.registrar_execucao(uuid, uuid, public.resultado_execucao, text, jsonb, timestamptz) from anon;
revoke execute on function public.conferir_tarefa(uuid, public.decisao_conferencia, text) from anon;

-- ===== supabase/migrations/20261210000004_agenda.sql =====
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

-- ===== supabase/migrations/20261210000005_alertas_preparo.sql =====
-- Alertas no celular e escolha de quem prepara o residente para a visita.

-- Quem prepara: uma pessoa específica, uma área, ou nenhuma tarefa.
alter table public.visitas add column preparo_responsavel_id uuid references public.perfis (id);
alter table public.visitas add column preparo_area_id uuid references public.areas (id);
alter table public.visitas add column preparo_criar boolean not null default true;

-- Alerta no celular no horário da tarefa.
alter table public.tarefas add column alertar boolean not null default false;
alter table public.tarefas add column alerta_enviado_em timestamptz;
alter table public.modelos_tarefa add column alertar boolean not null default false;
create index tarefas_alerta_idx on public.tarefas (prazo) where alertar and alerta_enviado_em is null;

-- Inscrições de notificação de cada celular.
create table public.push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfis (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  aparelho text,
  criado_em timestamptz not null default now()
);
alter table public.push_inscricoes enable row level security;
create policy push_proprias on public.push_inscricoes for all to authenticated
  using (perfil_id = auth.uid()) with check (perfil_id = auth.uid() and public.meu_papel() is not null);
grant select, insert, update, delete on public.push_inscricoes to authenticated;
grant all on public.push_inscricoes to service_role;

-- Gerar tarefas da rotina passa a copiar o "alertar" do modelo.
create or replace function public.gerar_tarefas(p_dia date) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_qtd integer;
begin
  if auth.uid() is not null and not public.eh_gestor() then
    raise exception 'Apenas gestores podem gerar tarefas' using errcode = '42501';
  end if;

  insert into public.tarefas (
    modelo_id, titulo, instrucoes, area_id, turno, responsavel_id, residente_id, local,
    prazo, tolerancia_min, exige_foto, alertar, criado_por
  )
  select
    m.id, m.titulo, m.instrucoes, m.area_id, m.turno, m.responsavel_id, m.residente_id, m.local,
    (p_dia + h) at time zone 'America/Sao_Paulo',
    m.tolerancia_min, m.exige_foto, m.alertar, m.criado_por
  from public.modelos_tarefa m
  cross join lateral unnest(m.horarios) as h
  left join public.residentes r on r.id = m.residente_id
  where m.ativo
    and (m.residente_id is null or r.ativo)
    and case m.recorrencia
      when 'diaria' then true
      when 'semanal' then extract(dow from p_dia)::smallint = any (m.dias_semana)
      when 'unica' then m.data_unica = p_dia
    end
  on conflict (modelo_id, prazo) do nothing;

  get diagnostics v_qtd = row_count;
  return v_qtd;
end $$;

-- Preparo da visita: criado já no agendamento, vence 15 min antes e avisa no celular.
create or replace function public.sincronizar_tarefas_visita() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_area uuid;
  v_nome text;
begin
  perform public.remover_tarefas_pendentes(new.id, null);
  if new.status <> 'agendada' or not new.preparo_criar then
    return new;
  end if;
  if exists (select 1 from public.tarefas where visita_id = new.id) then
    return new; -- já existe tarefa feita para esta visita
  end if;

  v_area := new.preparo_area_id;
  if v_area is null and new.preparo_responsavel_id is not null then
    select area_id into v_area from public.perfis where id = new.preparo_responsavel_id;
  end if;
  if v_area is null then
    select area_preparo_visita_id into v_area from public.config_agenda;
  end if;
  if v_area is null then
    return new;
  end if;

  select nome into v_nome from public.residentes where id = new.residente_id;
  insert into public.tarefas (titulo, instrucoes, area_id, responsavel_id, residente_id, prazo, tolerancia_min,
                              exige_foto, alertar, visita_id, criado_por)
  values (
    'Preparar ' || v_nome || ' para visita',
    'Visita de ' || new.visitante_nome || coalesce(' (' || new.parentesco || ')', '') ||
      ' às ' || to_char(new.inicio at time zone 'America/Sao_Paulo', 'HH24:MI') || '.',
    v_area, new.preparo_responsavel_id, new.residente_id, new.inicio - interval '15 minutes', 15,
    'nenhuma', true, new.id, new.criado_por
  );
  return new;
end $$;

drop trigger visitas_tarefas on public.visitas;
create trigger visitas_tarefas after insert or update of inicio, status, residente_id, preparo_responsavel_id,
  preparo_area_id, preparo_criar on public.visitas
  for each row execute function public.sincronizar_tarefas_visita();

-- Tarefas de consulta também avisam no celular.
create or replace function public.alertar_tarefas_consulta() returns trigger
language plpgsql as $$
begin
  if new.consulta_id is not null then
    new.alertar := true;
  end if;
  return new;
end $$;
create trigger tarefas_consulta_alerta before insert on public.tarefas
  for each row execute function public.alertar_tarefas_consulta();

-- Lista o que precisa ser avisado agora e para quem. Usada só pelo servidor (chave secreta).
create or replace function public.alertas_pendentes()
returns table (tarefa_id uuid, titulo text, instrucoes text, prazo timestamptz, perfil_id uuid)
language sql stable security definer set search_path = public as $$
  select t.id, t.titulo, t.instrucoes, t.prazo, p.id
  from public.tarefas t
  join public.perfis p on p.ativo and (
    p.id = t.responsavel_id
    or (t.responsavel_id is null and p.area_id = t.area_id
        and (t.turno is null or p.turno is null or p.turno = t.turno))
  )
  where t.alertar
    and t.alerta_enviado_em is null
    and t.status in ('pendente', 'devolvida')
    and t.prazo <= now()
    and t.prazo > now() - interval '30 minutes'
$$;
revoke execute on function public.alertas_pendentes() from public, anon, authenticated;
grant execute on function public.alertas_pendentes() to service_role;

-- ===== supabase/migrations/20261210000006_medicacao.sql =====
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

-- ===== supabase/migrations/20261210000007_prontuario.sql =====
-- Fase 2, parte 2: prontuário (sinais vitais, evolução, intercorrências) e passagem de plantão.
--
-- Regras:
--   * Qualquer pessoa ativa da equipe registra sinais vitais e anotações (inclusive sem internet:
--     o client_id gerado no celular evita duplicar).
--   * Registros de saúde não são alterados nem apagados. Para corrigir, faz-se um complemento.
--   * Quem vê o prontuário completo: gestores, enfermeira e quem dá medicação. Os demais veem
--     só o que eles mesmos registraram (LGPD: acesso mínimo necessário).
--   * Sinal fora da faixa do residente e intercorrência geram alerta no celular do supervisor e
--     da enfermeira.

set check_function_bodies = off;

alter table public.residentes add column diagnosticos text;
alter table public.residentes add column plano_saude text;
alter table public.residentes add column cartao_sus text;

create type public.tipo_sinal as enum ('pa_sistolica', 'pa_diastolica', 'fc', 'spo2', 'temperatura', 'glicemia');
create type public.tipo_registro as enum ('evolucao', 'intercorrencia');

create or replace function public.pode_ver_prontuario() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_gestor() or public.pode_ver_medicacao()
$$;

-- Faixa normal de cada sinal. A enfermeira ajusta por residente; sem ajuste, vale o padrão.
create table public.faixas_sinais (
  residente_id uuid not null references public.residentes (id),
  tipo public.tipo_sinal not null,
  minimo numeric(5, 1),
  maximo numeric(5, 1),
  atualizado_por uuid references public.perfis (id) default auth.uid(),
  atualizado_em timestamptz not null default now(),
  primary key (residente_id, tipo),
  constraint faixa_valida check (minimo is null or maximo is null or minimo <= maximo)
);

create or replace function public.faixa_padrao(p_tipo public.tipo_sinal, out minimo numeric, out maximo numeric)
language sql immutable as $$
  select case p_tipo when 'pa_sistolica' then 90 when 'pa_diastolica' then 50 when 'fc' then 50
                     when 'spo2' then 92 when 'temperatura' then 35.5 when 'glicemia' then 70 end,
         case p_tipo when 'pa_sistolica' then 160 when 'pa_diastolica' then 100 when 'fc' then 110
                     when 'spo2' then 100 when 'temperatura' then 37.7 when 'glicemia' then 250 end
$$;

create table public.sinais_vitais (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  residente_id uuid not null references public.residentes (id),
  medido_em timestamptz not null default now(),
  pa_sistolica smallint check (pa_sistolica between 40 and 300),
  pa_diastolica smallint check (pa_diastolica between 20 and 200),
  fc smallint check (fc between 20 and 250),
  spo2 smallint check (spo2 between 50 and 100),
  temperatura numeric(3, 1) check (temperatura between 30 and 45),
  glicemia smallint check (glicemia between 10 and 800),
  observacao text,
  fora_faixa text[] not null default '{}',
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now(),
  alerta_enviado_em timestamptz,
  constraint algum_sinal check (coalesce(pa_sistolica, pa_diastolica, fc, spo2, temperatura, glicemia) is not null),
  constraint pressao_completa check ((pa_sistolica is null) = (pa_diastolica is null))
);
create index sinais_residente on public.sinais_vitais (residente_id, medido_em desc);
create index sinais_alerta on public.sinais_vitais (criado_em) where alerta_enviado_em is null and fora_faixa <> '{}';

create table public.registros_prontuario (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  residente_id uuid not null references public.residentes (id),
  tipo public.tipo_registro not null,
  categoria text,                     -- intercorrência: queda, febre, vômito...
  texto text not null check (length(trim(texto)) > 0),
  ocorrido_em timestamptz not null default now(),
  complementa_id uuid references public.registros_prontuario (id),
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now(),
  alerta_enviado_em timestamptz
);
create index registros_residente on public.registros_prontuario (residente_id, ocorrido_em desc);
create index registros_alerta on public.registros_prontuario (criado_em)
  where alerta_enviado_em is null and tipo = 'intercorrencia';

-- Marca quais sinais saíram da faixa (do residente ou padrão) e limita a hora do celular.
create or replace function public.sinais_conferir_faixa() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_tipo public.tipo_sinal;
  v_valor numeric;
  v_min numeric;
  v_max numeric;
  v_fora text[] := '{}';
begin
  new.medido_em := least(new.medido_em, now() + interval '5 minutes');
  foreach v_tipo in array enum_range(null::public.tipo_sinal) loop
    v_valor := case v_tipo when 'pa_sistolica' then new.pa_sistolica when 'pa_diastolica' then new.pa_diastolica
                           when 'fc' then new.fc when 'spo2' then new.spo2 when 'temperatura' then new.temperatura
                           when 'glicemia' then new.glicemia end;
    continue when v_valor is null;
    select f.minimo, f.maximo into v_min, v_max from public.faixas_sinais f
     where f.residente_id = new.residente_id and f.tipo = v_tipo;
    if not found then
      select p.minimo, p.maximo into v_min, v_max from public.faixa_padrao(v_tipo) p;
    end if;
    if (v_min is not null and v_valor < v_min) or (v_max is not null and v_valor > v_max) then
      v_fora := v_fora || v_tipo::text;
    end if;
  end loop;
  new.fora_faixa := v_fora;
  new.alerta_enviado_em := null;
  return new;
end $$;
create trigger sinais_faixa before insert on public.sinais_vitais
  for each row execute function public.sinais_conferir_faixa();

create or replace function public.registros_hora() returns trigger
language plpgsql as $$
begin
  new.ocorrido_em := least(new.ocorrido_em, now() + interval '5 minutes');
  new.alerta_enviado_em := null;
  return new;
end $$;
create trigger registros_hora before insert on public.registros_prontuario
  for each row execute function public.registros_hora();

-- Imutáveis; só a marcação de alerta enviado pode mudar.
create or replace function public.so_marcar_alerta() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' or (to_jsonb(new) - 'alerta_enviado_em') is distinct from (to_jsonb(old) - 'alerta_enviado_em') then
    raise exception 'Registros de % não podem ser alterados nem apagados. Faça um complemento.', tg_table_name
      using errcode = '42501';
  end if;
  return new;
end $$;
create trigger sinais_imutaveis before update or delete on public.sinais_vitais
  for each row execute function public.so_marcar_alerta();
create trigger registros_imutaveis before update or delete on public.registros_prontuario
  for each row execute function public.so_marcar_alerta();

-- ---------------------------------------------------------------------------
-- Passagem de plantão: notas de quem sai e confirmação de leitura de quem entra.
-- turno = o turno que termina (diurno: 07h-19h do dia; noturno: 19h do dia às 07h do dia seguinte).
-- ---------------------------------------------------------------------------
create table public.passagem_notas (
  id uuid primary key default gen_random_uuid(),
  dia date not null,
  turno public.turno not null,
  texto text not null check (length(trim(texto)) > 0),
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now()
);
create index passagem_notas_turno on public.passagem_notas (dia, turno);
create trigger passagem_notas_imutaveis before update or delete on public.passagem_notas
  for each row execute function public.bloquear_alteracao();

create table public.passagem_leituras (
  dia date not null,
  turno public.turno not null,
  perfil_id uuid not null default auth.uid() references public.perfis (id),
  lido_em timestamptz not null default now(),
  primary key (dia, turno, perfil_id)
);
create trigger passagem_leituras_imutaveis before update or delete on public.passagem_leituras
  for each row execute function public.bloquear_alteracao();

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------
alter table public.faixas_sinais enable row level security;
alter table public.sinais_vitais enable row level security;
alter table public.registros_prontuario enable row level security;
alter table public.passagem_notas enable row level security;
alter table public.passagem_leituras enable row level security;

create policy faixas_ler on public.faixas_sinais for select to authenticated using (public.meu_papel() is not null);
create policy faixas_enfermeira on public.faixas_sinais for all to authenticated
  using (public.pode_aprovar_receita()) with check (public.pode_aprovar_receita());

create policy sinais_ver on public.sinais_vitais for select to authenticated
  using (public.pode_ver_prontuario() or registrado_por = auth.uid());
create policy sinais_registrar on public.sinais_vitais for insert to authenticated
  with check (public.meu_papel() is not null and registrado_por = auth.uid());

create policy registros_ver on public.registros_prontuario for select to authenticated
  using (public.pode_ver_prontuario() or registrado_por = auth.uid());
create policy registros_criar on public.registros_prontuario for insert to authenticated
  with check (public.meu_papel() is not null and registrado_por = auth.uid());

create policy passagem_notas_ver on public.passagem_notas for select to authenticated using (public.meu_papel() is not null);
create policy passagem_notas_criar on public.passagem_notas for insert to authenticated
  with check (public.meu_papel() is not null and registrado_por = auth.uid());
create policy passagem_leituras_ver on public.passagem_leituras for select to authenticated using (public.meu_papel() is not null);
create policy passagem_leituras_criar on public.passagem_leituras for insert to authenticated
  with check (public.meu_papel() is not null and perfil_id = auth.uid());

grant select, insert, update, delete on public.faixas_sinais to authenticated;
grant select, insert on public.sinais_vitais, public.registros_prontuario, public.passagem_notas,
  public.passagem_leituras to authenticated;
grant all on public.faixas_sinais, public.sinais_vitais, public.registros_prontuario, public.passagem_notas,
  public.passagem_leituras to service_role;

-- Nomes de quem registrou, para mostrar no prontuário e na passagem (sem expor o resto do perfil).
-- (perfis já é legível pela equipe na fase 1.)

-- ---------------------------------------------------------------------------
-- Alertas de saúde para o celular (chamado pela rota /api/alertas, como as tarefas)
-- ---------------------------------------------------------------------------
create or replace function public.alertas_saude_pendentes()
returns table (origem text, registro_id uuid, residente_id uuid, titulo text, corpo text, perfil_id uuid)
language sql stable security definer set search_path = public as $$
  with destinatarios as (
    select id from public.perfis where ativo and (papel = 'supervisor' or aprova_receitas)
  ),
  eventos as (
    select 'sinal'::text as origem, s.id, s.residente_id,
           'Sinal fora da faixa: ' || r.nome as titulo,
           concat_ws(' · ',
             case when s.pa_sistolica is not null then 'PA ' || s.pa_sistolica || 'x' || s.pa_diastolica end,
             case when s.fc is not null then 'FC ' || s.fc end,
             case when s.spo2 is not null then 'Sat ' || s.spo2 || '%' end,
             case when s.temperatura is not null then 'Temp ' || replace(s.temperatura::text, '.', ',') end,
             case when s.glicemia is not null then 'Glic ' || s.glicemia end) as corpo,
           s.registrado_por
      from public.sinais_vitais s join public.residentes r on r.id = s.residente_id
     where s.alerta_enviado_em is null and s.fora_faixa <> '{}' and s.criado_em > now() - interval '6 hours'
    union all
    select 'registro', g.id, g.residente_id,
           'Intercorrência: ' || r.nome || coalesce(' (' || g.categoria || ')', ''),
           left(g.texto, 140), g.registrado_por
      from public.registros_prontuario g join public.residentes r on r.id = g.residente_id
     where g.alerta_enviado_em is null and g.tipo = 'intercorrencia' and g.criado_em > now() - interval '6 hours'
  )
  select e.origem, e.id, e.residente_id, e.titulo, e.corpo, d.id
    from eventos e cross join destinatarios d
   where d.id <> e.registrado_por
$$;

create or replace function public.marcar_alertas_saude(p_sinais uuid[], p_registros uuid[]) returns void
language sql security definer set search_path = public as $$
  update public.sinais_vitais set alerta_enviado_em = now() where id = any (p_sinais) and alerta_enviado_em is null;
  update public.registros_prontuario set alerta_enviado_em = now() where id = any (p_registros) and alerta_enviado_em is null;
$$;

revoke execute on function public.alertas_saude_pendentes(), public.marcar_alertas_saude(uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.alertas_saude_pendentes(), public.marcar_alertas_saude(uuid[], uuid[]) to service_role;
grant execute on function public.pode_ver_prontuario(), public.faixa_padrao(public.tipo_sinal) to authenticated, service_role;

-- ===== supabase/migrations/20261210000008_cardapio.sql =====
-- Cardápio semanal da nutricionista e tarefas da cozinha.
--
-- Regras:
--   * Quem lança o cardápio: a nutricionista (marcada na Equipe), supervisor ou administrador.
--   * O cardápio fica em rascunho até ser publicado. A equipe só vê o que foi publicado.
--   * Ao publicar, o sistema cria as tarefas da semana: uma por refeição na área da cozinha
--     (com foto do prato pronto), uma de "ajudar na refeição" para quem precisa de ajuda, e as
--     tarefas de véspera (descongelar, deixar de molho).
--   * Corrigir um cardápio publicado atualiza as tarefas que ainda não foram feitas.
--     Tarefas já feitas não mudam.
--   * Se a quarta-feira passar das 18h sem o cardápio da semana seguinte, chega alerta no
--     celular do administrador e da nutricionista.

set check_function_bodies = off;

-- Permissão da nutricionista e marcações de cada idoso.
alter table public.perfis add column nutricionista boolean not null default false;
alter table public.residentes add column dieta_pastosa boolean not null default false;
alter table public.residentes add column ajuda_alimentar boolean not null default false;

create or replace function public.pode_editar_cardapio() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel in ('admin', 'supervisor') or nutricionista
                   from public.perfis where id = auth.uid() and ativo), false)
$$;

create type public.refeicao as enum ('cafe', 'colacao', 'almoco', 'lanche', 'jantar', 'ceia');
create type public.status_cardapio as enum ('rascunho', 'publicado');

-- Configuração da cozinha (uma linha só).
create table public.config_cozinha (
  id boolean primary key default true check (id),
  area_cozinha_id uuid references public.areas (id),
  area_ajuda_id uuid references public.areas (id),
  h_cafe time not null default '08:00',
  h_colacao time not null default '10:00',
  h_almoco time not null default '12:00',
  h_lanche time not null default '15:00',
  h_jantar time not null default '18:00',
  h_ceia time not null default '22:00',
  h_vespera time not null default '14:00'
);
insert into public.config_cozinha default values;
-- Se já existir uma área chamada Cozinha, ela é usada.
update public.config_cozinha set area_cozinha_id = (
  select id from public.areas where ativa and lower(nome) in ('cozinha', 'nutrição', 'nutricao') order by nome limit 1);

create or replace function public.horario_refeicao(p public.refeicao) returns time
language sql stable security definer set search_path = public as $$
  select case p when 'cafe' then h_cafe when 'colacao' then h_colacao when 'almoco' then h_almoco
                when 'lanche' then h_lanche when 'jantar' then h_jantar else h_ceia end
  from public.config_cozinha
$$;

create or replace function public.nome_refeicao(p public.refeicao) returns text
language sql immutable as $$
  select case p when 'cafe' then 'Café da manhã' when 'colacao' then 'Colação' when 'almoco' then 'Almoço'
                when 'lanche' then 'Lanche da tarde' when 'jantar' then 'Jantar' else 'Ceia' end
$$;

-- ---------------------------------------------------------------------------
-- Cardápio da semana (segunda a domingo)
-- ---------------------------------------------------------------------------
create table public.cardapios (
  id uuid primary key default gen_random_uuid(),
  semana date not null unique check (extract(isodow from semana) = 1), -- segunda-feira
  status public.status_cardapio not null default 'rascunho',
  arquivo text, -- PDF original no bucket "documentos" (cardapios/...)
  criado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  publicado_por uuid references public.perfis (id),
  publicado_em timestamptz
);
create trigger cardapios_atualizado before update on public.cardapios
  for each row execute function public.tocar_atualizado_em();

create table public.cardapio_itens (
  cardapio_id uuid not null references public.cardapios (id) on delete cascade,
  dia date not null,
  refeicao public.refeicao not null,
  prato text not null default '',
  pastosa text not null default '', -- versão "boca" / dieta pastosa
  primary key (cardapio_id, dia, refeicao)
);

-- Tarefas de véspera (ex.: descongelar o frango de amanhã). "dia" é o dia de fazer.
create table public.cardapio_vespera (
  id uuid primary key default gen_random_uuid(),
  cardapio_id uuid not null references public.cardapios (id) on delete cascade,
  dia date not null,
  horario time not null default '14:00',
  texto text not null check (length(trim(texto)) > 0)
);
create index cardapio_vespera_cardapio on public.cardapio_vespera (cardapio_id);

-- Os dias do item precisam estar dentro da semana do cardápio.
create or replace function public.cardapio_item_na_semana() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_semana date;
begin
  select semana into v_semana from public.cardapios where id = new.cardapio_id;
  if new.dia < v_semana or new.dia > v_semana + 6 then
    raise exception 'O dia % não pertence à semana deste cardápio', new.dia using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger cardapio_itens_semana before insert or update on public.cardapio_itens
  for each row execute function public.cardapio_item_na_semana();

-- Ligação das tarefas geradas com o cardápio.
alter table public.tarefas add column cardapio_id uuid references public.cardapios (id) on delete set null;
alter table public.tarefas add column cozinha_chave text unique;

-- ---------------------------------------------------------------------------
-- Geração das tarefas da cozinha
-- ---------------------------------------------------------------------------
create or replace function public.sincronizar_tarefas_cozinha(p_cardapio uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_cfg public.config_cozinha;
  v_card public.cardapios;
  v_pastosa text;
  v_ajuda text;
  v_qtd integer;
begin
  if auth.uid() is not null and not public.pode_editar_cardapio() then
    raise exception 'Sem permissão para o cardápio' using errcode = '42501';
  end if;
  select * into v_cfg from public.config_cozinha;
  select * into v_card from public.cardapios where id = p_cardapio;
  if v_card.id is null then
    raise exception 'Cardápio não encontrado' using errcode = 'P0001';
  end if;

  create temp table if not exists _desejadas (
    chave text primary key, titulo text, instrucoes text, area_id uuid, prazo timestamptz,
    exige_foto public.exigencia_foto, alertar boolean
  ) on commit drop;
  truncate _desejadas;

  if v_card.status = 'publicado' and v_cfg.area_cozinha_id is not null then
    select string_agg(nome || coalesce(' (quarto ' || quarto || ')', ''), ', ' order by nome)
      into v_pastosa from public.residentes where ativo and dieta_pastosa;
    select string_agg(nome || coalesce(' (quarto ' || quarto || ')', ''), ', ' order by nome)
      into v_ajuda from public.residentes where ativo and ajuda_alimentar;

    -- Uma tarefa por refeição, com foto do prato pronto.
    insert into _desejadas
    select 'ref:' || i.dia || ':' || i.refeicao,
           public.nome_refeicao(i.refeicao),
           trim(i.prato) ||
             case when trim(i.pastosa) <> '' then E'\n\nDieta pastosa: ' || trim(i.pastosa) else '' end ||
             case when v_pastosa is not null then E'\n' ||
               case when trim(i.pastosa) <> '' then 'Para: ' else E'\nDieta pastosa: ' end || v_pastosa else '' end,
           v_cfg.area_cozinha_id,
           (i.dia + public.horario_refeicao(i.refeicao)) at time zone 'America/Sao_Paulo',
           'uma', false
      from public.cardapio_itens i
     where i.cardapio_id = p_cardapio and trim(i.prato) <> '';

    -- Ajudar na refeição quem precisa (área configurada, normalmente os cuidadores).
    if v_cfg.area_ajuda_id is not null and v_ajuda is not null then
      insert into _desejadas
      select 'ajuda:' || i.dia || ':' || i.refeicao,
             'Ajudar na refeição: ' || public.nome_refeicao(i.refeicao),
             v_ajuda,
             v_cfg.area_ajuda_id,
             (i.dia + public.horario_refeicao(i.refeicao)) at time zone 'America/Sao_Paulo',
             'nenhuma', false
        from public.cardapio_itens i
       where i.cardapio_id = p_cardapio and trim(i.prato) <> '';
    end if;

    -- Véspera: avisa no celular, sem foto.
    insert into _desejadas
    select 'vesp:' || v.id, 'Véspera: ' || left(split_part(trim(v.texto), E'\n', 1), 80), trim(v.texto),
           v_cfg.area_cozinha_id, (v.dia + v.horario) at time zone 'America/Sao_Paulo', 'nenhuma', true
      from public.cardapio_vespera v
     where v.cardapio_id = p_cardapio;
  end if;

  delete from _desejadas where prazo <= now();

  -- Remove o que não vale mais e ainda não foi feito.
  delete from public.tarefas t
   where t.cardapio_id = p_cardapio
     and t.status = 'pendente'
     and t.prazo > now()
     and not exists (select 1 from _desejadas d where d.chave = t.cozinha_chave)
     and not exists (select 1 from public.execucoes e where e.tarefa_id = t.id);

  insert into public.tarefas (titulo, instrucoes, area_id, prazo, tolerancia_min, exige_foto, alertar,
                              cardapio_id, cozinha_chave, criado_por)
  select d.titulo, d.instrucoes, d.area_id, d.prazo, 60, d.exige_foto, d.alertar, p_cardapio, d.chave,
         coalesce(v_card.publicado_por, v_card.criado_por)
    from _desejadas d
  on conflict (cozinha_chave) do update
     set titulo = excluded.titulo, instrucoes = excluded.instrucoes, area_id = excluded.area_id,
         prazo = excluded.prazo, exige_foto = excluded.exige_foto, alertar = excluded.alertar,
         alerta_enviado_em = case when tarefas.prazo = excluded.prazo then tarefas.alerta_enviado_em end
   where tarefas.status = 'pendente';

  select count(*) into v_qtd from _desejadas;
  return v_qtd;
end $$;

-- Atualiza as tarefas de todos os cardápios publicados que ainda têm dias pela frente
-- (depois de mudar horários, áreas ou as marcações dos idosos).
create or replace function public.sincronizar_cozinha_futuro() returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is not null and not public.pode_editar_cardapio() then
    raise exception 'Sem permissão para o cardápio' using errcode = '42501';
  end if;
  for v_id in
    select id from public.cardapios
     where status = 'publicado' and semana + 7 >= (now() at time zone 'America/Sao_Paulo')::date
  loop
    perform public.sincronizar_tarefas_cozinha(v_id);
  end loop;
end $$;

create or replace function public.publicar_cardapio(p_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode_editar_cardapio() then
    raise exception 'Sem permissão para publicar o cardápio' using errcode = '42501';
  end if;
  if (select area_cozinha_id from public.config_cozinha) is null then
    raise exception 'Escolha a área da cozinha em Configurações antes de publicar' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.cardapio_itens where cardapio_id = p_id and trim(prato) <> '') then
    raise exception 'O cardápio está vazio' using errcode = 'P0001';
  end if;
  update public.cardapios
     set status = 'publicado',
         publicado_por = coalesce(publicado_por, auth.uid()),
         publicado_em = coalesce(publicado_em, now())
   where id = p_id;
  return public.sincronizar_tarefas_cozinha(p_id);
end $$;

-- A nutricionista marca dieta pastosa e ajuda para comer sem precisar editar o cadastro todo.
create or replace function public.marcar_dieta(p_residente uuid, p_pastosa boolean, p_ajuda boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode_editar_cardapio() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update public.residentes set dieta_pastosa = p_pastosa, ajuda_alimentar = p_ajuda where id = p_residente;
end $$;

-- ---------------------------------------------------------------------------
-- Alerta de quarta-feira: cardápio da semana seguinte ainda não publicado
-- ---------------------------------------------------------------------------
create table public.cardapio_avisos (
  semana date primary key,
  enviado_em timestamptz not null default now()
);

-- Devolve a semana em falta e quem deve ser avisado (de quarta 18h até sábado).
create or replace function public.aviso_cardapio_pendente()
returns table (semana date, perfil_id uuid)
language sql stable security definer set search_path = public as $$
  with agora as (select (now() at time zone 'America/Sao_Paulo') as t),
  alvo as (
    select (a.t::date + (8 - extract(isodow from a.t)::int)) as semana
      from agora a
     where (extract(isodow from a.t) = 3 and a.t::time >= '18:00')
        or extract(isodow from a.t) in (4, 5, 6)
  )
  select s.semana, p.id
    from alvo s
    join public.perfis p on p.ativo and (p.papel = 'admin' or p.nutricionista)
   where not exists (select 1 from public.cardapios c where c.semana = s.semana and c.status = 'publicado')
     and not exists (select 1 from public.cardapio_avisos v where v.semana = s.semana)
$$;

create or replace function public.marcar_aviso_cardapio(p_semana date) returns void
language sql security definer set search_path = public as $$
  insert into public.cardapio_avisos (semana) values (p_semana) on conflict do nothing;
$$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.config_cozinha enable row level security;
alter table public.cardapios enable row level security;
alter table public.cardapio_itens enable row level security;
alter table public.cardapio_vespera enable row level security;
alter table public.cardapio_avisos enable row level security;

create policy config_cozinha_ler on public.config_cozinha for select to authenticated
  using (public.meu_papel() is not null);
create policy config_cozinha_admin on public.config_cozinha for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- A equipe vê o cardápio publicado; rascunhos só quem lança.
create policy cardapios_ver on public.cardapios for select to authenticated
  using ((status = 'publicado' and public.meu_papel() is not null) or public.pode_editar_cardapio());
-- Só nasce como rascunho; publicar é pela função publicar_cardapio.
create policy cardapios_criar on public.cardapios for insert to authenticated
  with check (public.pode_editar_cardapio() and status = 'rascunho' and criado_por = auth.uid()
              and publicado_por is null and publicado_em is null);
create policy cardapios_editar on public.cardapios for update to authenticated
  using (public.pode_editar_cardapio()) with check (public.pode_editar_cardapio());
create policy cardapios_apagar on public.cardapios for delete to authenticated
  using (public.pode_editar_cardapio() and status = 'rascunho');

create policy cardapio_itens_ver on public.cardapio_itens for select to authenticated
  using (exists (select 1 from public.cardapios c where c.id = cardapio_id));
create policy cardapio_itens_editar on public.cardapio_itens for all to authenticated
  using (public.pode_editar_cardapio()) with check (public.pode_editar_cardapio());

create policy cardapio_vespera_ver on public.cardapio_vespera for select to authenticated
  using (exists (select 1 from public.cardapios c where c.id = cardapio_id));
create policy cardapio_vespera_editar on public.cardapio_vespera for all to authenticated
  using (public.pode_editar_cardapio()) with check (public.pode_editar_cardapio());

-- Um cardápio publicado não volta para rascunho pelo app (as tarefas já existem).
create or replace function public.cardapio_sem_despublicar() returns trigger
language plpgsql as $$
begin
  if old.status = 'publicado' and new.status <> 'publicado' then
    raise exception 'Um cardápio publicado não volta para rascunho' using errcode = 'P0001';
  end if;
  -- Pelo app (papel authenticated) só se publica pela função publicar_cardapio.
  if new.status = 'publicado' and old.status <> 'publicado' and current_user = 'authenticated' then
    raise exception 'Use publicar_cardapio para publicar' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger cardapios_status before update on public.cardapios
  for each row execute function public.cardapio_sem_despublicar();

grant select on public.config_cozinha to authenticated;
grant update on public.config_cozinha to authenticated;
grant select, insert, update, delete on public.cardapios, public.cardapio_itens, public.cardapio_vespera to authenticated;
grant all on public.config_cozinha, public.cardapios, public.cardapio_itens, public.cardapio_vespera,
  public.cardapio_avisos to service_role;

revoke execute on function public.sincronizar_tarefas_cozinha(uuid), public.sincronizar_cozinha_futuro(),
  public.publicar_cardapio(uuid), public.marcar_dieta(uuid, boolean, boolean) from public, anon;
grant execute on function public.sincronizar_tarefas_cozinha(uuid), public.sincronizar_cozinha_futuro(),
  public.publicar_cardapio(uuid), public.marcar_dieta(uuid, boolean, boolean), public.pode_editar_cardapio(),
  public.horario_refeicao(public.refeicao), public.nome_refeicao(public.refeicao) to authenticated, service_role;
revoke execute on function public.aviso_cardapio_pendente(), public.marcar_aviso_cardapio(date) from public, anon, authenticated;
grant execute on function public.aviso_cardapio_pendente(), public.marcar_aviso_cardapio(date) to service_role;

-- PDF original do cardápio no bucket "documentos", pasta cardapios/...
create policy documentos_cardapio_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and (storage.foldername(name))[1] = 'cardapios' and public.pode_editar_cardapio());
create policy documentos_cardapio_ver on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and (storage.foldername(name))[1] = 'cardapios' and public.meu_papel() is not null);

-- ===== supabase/migrations/20261210000009_nutricao.sql =====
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

-- ===== supabase/migrations/20261210000010_estoque.sql =====
-- Fase 2, parte 3: estoque de remédios por residente.
--
-- Regras:
--   * Cada item de estoque é de um residente (o armário é geral, mas a caixa é de alguém).
--   * Modo "unidade" (comprimido, cápsula, sachê, ampola): cada dose "Dado" desconta sozinha.
--     Modo "frasco" (gotas, xarope, pomada): conta frascos fechados; desconta ao abrir um novo.
--   * Saldo = soma dos movimentos. Movimentos não são alterados nem apagados.
--   * Entrada, ajuste e contagem: enfermeira ou supervisor. Abrir frasco: quem dá medicação.
--   * Aviso para pedir: quando o remédio dá para 7 dias ou menos (ou quando abriram o último frasco).
--   * Validade dos lotes: aviso 30 dias antes.
--   * Contagem semanal dos controlados pela enfermeira; diferença gera alerta no celular.

set check_function_bodies = off;

create type public.modo_estoque as enum ('unidade', 'frasco');
create type public.tipo_movimento as enum ('entrada', 'saida_dose', 'abertura', 'perda', 'devolucao', 'ajuste', 'contagem');

create table public.estoque_itens (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid not null references public.residentes (id),
  nome text not null check (length(trim(nome)) > 0),     -- ex.: "Losartana 50 mg comprimido"
  modo public.modo_estoque not null default 'unidade',
  controle public.controle_medicamento not null default 'nenhum',
  dias_aviso smallint not null default 7 check (dias_aviso between 1 and 60),
  ativo boolean not null default true,
  criado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now()
);
create index estoque_itens_residente on public.estoque_itens (residente_id) where ativo;

-- Ligação da prescrição com o estoque (pode ser feita depois de a prescrição existir).
alter table public.prescricoes add column estoque_item_id uuid references public.estoque_itens (id);
alter table public.prescricoes add column qtd_por_dose numeric(6, 2) check (qtd_por_dose > 0);

create table public.movimentos_estoque (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.estoque_itens (id),
  tipo public.tipo_movimento not null,
  quantidade numeric(8, 2) not null,          -- positiva entra, negativa sai
  origem text check (origem in ('farmacia', 'familia', 'saldo_inicial', 'outro')),
  lote text,
  validade date,
  arquivo text,                               -- foto da nota (bucket documentos, pasta estoque/)
  motivo text,
  contado numeric(8, 2),                      -- contagem: quanto havia de fato
  saldo_sistema numeric(8, 2),                -- contagem: quanto o sistema dizia
  administracao_id uuid unique references public.administracoes (id),
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now(),
  alerta_enviado_em timestamptz
);
create index movimentos_item on public.movimentos_estoque (item_id, criado_em desc);
create trigger movimentos_imutaveis before update or delete on public.movimentos_estoque
  for each row execute function public.so_marcar_alerta();

-- Lote vencido ou acabado: some da lista de validade.
create table public.lotes_encerrados (
  movimento_id uuid primary key references public.movimentos_estoque (id),
  motivo text not null,
  encerrado_por uuid not null default auth.uid() references public.perfis (id),
  encerrado_em timestamptz not null default now()
);

alter table public.estoque_itens enable row level security;
alter table public.movimentos_estoque enable row level security;
alter table public.lotes_encerrados enable row level security;

create policy estoque_itens_ver on public.estoque_itens for select to authenticated using (public.pode_ver_medicacao());
create policy movimentos_ver on public.movimentos_estoque for select to authenticated using (public.pode_ver_medicacao());
create policy lotes_encerrados_ver on public.lotes_encerrados for select to authenticated using (public.pode_ver_medicacao());
-- Gravação só pelas funções abaixo.

grant select on public.estoque_itens, public.movimentos_estoque, public.lotes_encerrados to authenticated;
grant all on public.estoque_itens, public.movimentos_estoque, public.lotes_encerrados to service_role;

create policy documentos_estoque_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and (storage.foldername(name))[1] = 'estoque' and public.pode_cadastrar_receita());
create policy documentos_estoque_ver on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and (storage.foldername(name))[1] = 'estoque' and public.pode_ver_medicacao());

-- ---------------------------------------------------------------------------
-- Baixa automática: cada dose "Dado" de remédio ligado ao estoque (modo unidade).
-- ---------------------------------------------------------------------------
create or replace function public.baixar_estoque_dose() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_item uuid;
  v_qtd numeric;
begin
  if new.resultado <> 'dado' then return new; end if;
  select p.estoque_item_id, p.qtd_por_dose into v_item, v_qtd
    from public.prescricoes p join public.estoque_itens i on i.id = p.estoque_item_id
   where p.id = new.prescricao_id and i.modo = 'unidade';
  if v_item is not null and v_qtd is not null then
    insert into public.movimentos_estoque (item_id, tipo, quantidade, administracao_id, registrado_por)
    values (v_item, 'saida_dose', -v_qtd, new.id, new.registrado_por);
  end if;
  return new;
end $$;
create trigger administracoes_baixa after insert on public.administracoes
  for each row execute function public.baixar_estoque_dose();

-- ---------------------------------------------------------------------------
-- Funções de gravação
-- ---------------------------------------------------------------------------

-- Liga uma prescrição a um item (existente, ou cria um novo com o nome informado).
create or replace function public.ligar_estoque(
  p_prescricao uuid, p_item uuid, p_nome text, p_modo public.modo_estoque, p_qtd_por_dose numeric
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_p public.prescricoes;
  v_item uuid := p_item;
begin
  if not public.pode_cadastrar_receita() then
    raise exception 'Só a enfermeira ou o supervisor mexe no estoque' using errcode = '42501';
  end if;
  select * into v_p from public.prescricoes where id = p_prescricao;
  if v_p.id is null then raise exception 'Prescrição não encontrada' using errcode = 'P0001'; end if;
  if v_item is null then
    if length(trim(coalesce(p_nome, ''))) = 0 then raise exception 'Informe o nome do item' using errcode = 'P0001'; end if;
    insert into public.estoque_itens (residente_id, nome, modo, controle, criado_por)
    values (v_p.residente_id, trim(p_nome), coalesce(p_modo, 'unidade'), v_p.controle, auth.uid())
    returning id into v_item;
  elsif not exists (select 1 from public.estoque_itens where id = v_item and residente_id = v_p.residente_id) then
    raise exception 'Este item é de outro residente' using errcode = 'P0001';
  end if;
  if (select modo from public.estoque_itens where id = v_item) = 'unidade' and coalesce(p_qtd_por_dose, 0) <= 0 then
    raise exception 'Informe quanto sai por dose (ex.: 1 comprimido = 1; meio = 0,5)' using errcode = 'P0001';
  end if;
  update public.prescricoes set estoque_item_id = v_item, qtd_por_dose = nullif(p_qtd_por_dose, 0) where id = p_prescricao;
  return v_item;
end $$;

-- Entrada, perda, devolução ou ajuste. Quantidade sempre positiva; o sinal vem do tipo.
create or replace function public.movimentar_estoque(
  p_item uuid, p_tipo public.tipo_movimento, p_quantidade numeric, p_origem text,
  p_lote text, p_validade date, p_motivo text, p_arquivo text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_qtd numeric;
begin
  if not public.pode_cadastrar_receita() then
    raise exception 'Só a enfermeira ou o supervisor mexe no estoque' using errcode = '42501';
  end if;
  if not exists (select 1 from public.estoque_itens where id = p_item) then
    raise exception 'Item não encontrado' using errcode = 'P0001';
  end if;
  if coalesce(p_quantidade, 0) <= 0 then raise exception 'Informe a quantidade' using errcode = 'P0001'; end if;
  if p_tipo = 'entrada' then
    if p_origem is null then raise exception 'Informe de onde veio (farmácia ou família)' using errcode = 'P0001'; end if;
    v_qtd := p_quantidade;
  elsif p_tipo in ('perda', 'devolucao') then
    if length(trim(coalesce(p_motivo, ''))) = 0 then raise exception 'Informe o motivo' using errcode = 'P0001'; end if;
    v_qtd := -p_quantidade;
  else
    raise exception 'Tipo de movimento inválido aqui' using errcode = 'P0001';
  end if;
  if p_arquivo is not null and split_part(p_arquivo, '/', 1) <> 'estoque' then
    raise exception 'Arquivo inválido' using errcode = 'P0001';
  end if;
  insert into public.movimentos_estoque (item_id, tipo, quantidade, origem, lote, validade, motivo, arquivo, registrado_por)
  values (p_item, p_tipo, v_qtd, case when p_tipo = 'entrada' then p_origem end, nullif(trim(p_lote), ''),
          case when p_tipo = 'entrada' then p_validade end, nullif(trim(p_motivo), ''), p_arquivo, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Abriu um frasco novo (modo frasco). Quem dá medicação também pode.
create or replace function public.abrir_frasco(p_item uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not public.pode_dar_medicacao() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.estoque_itens where id = p_item and modo = 'frasco') then
    raise exception 'Este item não é controlado por frasco' using errcode = 'P0001';
  end if;
  insert into public.movimentos_estoque (item_id, tipo, quantidade, registrado_por)
  values (p_item, 'abertura', -1, auth.uid()) returning id into v_id;
  return v_id;
end $$;

-- Contagem física: registra a diferença entre o contado e o sistema.
create or replace function public.contar_estoque(p_item uuid, p_contado numeric, p_motivo text) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v_saldo numeric;
  v_dif numeric;
begin
  if not public.pode_cadastrar_receita() then
    raise exception 'Só a enfermeira ou o supervisor faz a contagem' using errcode = '42501';
  end if;
  if p_contado is null or p_contado < 0 then raise exception 'Informe quanto foi contado' using errcode = 'P0001'; end if;
  perform 1 from public.estoque_itens where id = p_item for update;
  if not found then raise exception 'Item não encontrado' using errcode = 'P0001'; end if;
  select coalesce(sum(quantidade), 0) into v_saldo from public.movimentos_estoque where item_id = p_item;
  v_dif := p_contado - v_saldo;
  if v_dif <> 0 and length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'A contagem não bateu com o sistema (diferença de %). Explique o motivo.', v_dif using errcode = 'P0001';
  end if;
  insert into public.movimentos_estoque (item_id, tipo, quantidade, contado, saldo_sistema, motivo, registrado_por, alerta_enviado_em)
  values (p_item, 'contagem', v_dif, p_contado, v_saldo, nullif(trim(p_motivo), ''), auth.uid(),
          case when v_dif = 0 then now() end); -- sem diferença: não precisa alertar
  return v_dif;
end $$;

create or replace function public.encerrar_lote(p_movimento uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode_cadastrar_receita() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.movimentos_estoque where id = p_movimento and tipo = 'entrada') then
    raise exception 'Lote não encontrado' using errcode = 'P0001';
  end if;
  insert into public.lotes_encerrados (movimento_id, motivo, encerrado_por)
  values (p_movimento, coalesce(nullif(trim(p_motivo), ''), 'Acabou'), auth.uid())
  on conflict (movimento_id) do nothing;
end $$;

create or replace function public.editar_item_estoque(p_item uuid, p_nome text, p_dias_aviso smallint, p_ativo boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode_cadastrar_receita() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update public.estoque_itens
     set nome = coalesce(nullif(trim(p_nome), ''), nome), dias_aviso = coalesce(p_dias_aviso, dias_aviso), ativo = coalesce(p_ativo, ativo)
   where id = p_item;
end $$;

-- ---------------------------------------------------------------------------
-- Resumo: saldo, consumo por dia, para quantos dias dá, se precisa pedir, validade e contagem.
-- ---------------------------------------------------------------------------
create or replace function public.estoque_resumo()
returns table (
  item_id uuid, residente_id uuid, residente_nome text, responsavel_nome text, responsavel_telefone text,
  nome text, modo public.modo_estoque, controle public.controle_medicamento, dias_aviso smallint,
  saldo numeric, consumo_dia numeric, dias_restantes integer, pedir boolean,
  proxima_validade date, ultima_contagem timestamptz, em_uso boolean
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pode_ver_medicacao() then
    raise exception 'Sem acesso ao estoque' using errcode = '42501';
  end if;
  return query
  with base as (
    select i.*, r.nome as rnome, r.responsavel_nome as rresp, r.responsavel_telefone as rtel,
           coalesce((select sum(m.quantidade) from public.movimentos_estoque m where m.item_id = i.id), 0) as v_saldo,
           coalesce((select sum(p.qtd_por_dose * cardinality(p.horarios)) from public.prescricoes p
                      where p.estoque_item_id = i.id and p.status = 'ativa' and not p.se_necessario
                        and (p.fim is null or p.fim >= (now() at time zone 'America/Sao_Paulo')::date)), 0)
           + coalesce((select -sum(m.quantidade) / 30.0 from public.movimentos_estoque m
                        join public.administracoes a on a.id = m.administracao_id
                       where m.item_id = i.id and a.previsto_em is null and m.criado_em > now() - interval '30 days'), 0)
             as v_consumo,
           exists (select 1 from public.prescricoes p where p.estoque_item_id = i.id and p.status = 'ativa') as v_uso
      from public.estoque_itens i join public.residentes r on r.id = i.residente_id
     where i.ativo and r.ativo
  )
  select b.id, b.residente_id, b.rnome, b.rresp, b.rtel, b.nome, b.modo, b.controle, b.dias_aviso,
         b.v_saldo, round(b.v_consumo, 2),
         case when b.modo = 'unidade' and b.v_consumo > 0 then greatest(floor(b.v_saldo / b.v_consumo), 0)::integer end,
         b.v_uso and case when b.modo = 'unidade' then b.v_consumo > 0 and b.v_saldo / b.v_consumo <= b.dias_aviso
                          else b.v_saldo <= 0 end,
         (select min(m.validade) from public.movimentos_estoque m
           where m.item_id = b.id and m.tipo = 'entrada' and m.validade is not null
             and not exists (select 1 from public.lotes_encerrados l where l.movimento_id = m.id)),
         (select max(m.criado_em) from public.movimentos_estoque m where m.item_id = b.id and m.tipo = 'contagem'),
         b.v_uso
    from base b
   order by b.rnome, b.nome;
end $$;

-- ---------------------------------------------------------------------------
-- Alerta de contagem com diferença (enviado pela rota /api/alertas junto com os de saúde).
-- ---------------------------------------------------------------------------
create or replace function public.alertas_estoque_pendentes()
returns table (movimento_id uuid, residente_id uuid, titulo text, corpo text, perfil_id uuid)
language sql stable security definer set search_path = public as $$
  select m.id, i.residente_id, 'Contagem não bateu: ' || r.nome,
         i.nome || ': contado ' || trim(to_char(m.contado, 'FM999990.##')) || ', sistema ' || trim(to_char(m.saldo_sistema, 'FM999990.##'))
           || coalesce(' · ' || m.motivo, ''),
         d.id
    from public.movimentos_estoque m
    join public.estoque_itens i on i.id = m.item_id
    join public.residentes r on r.id = i.residente_id
    join public.perfis d on d.ativo and (d.papel = 'supervisor' or d.aprova_receitas) and d.id <> m.registrado_por
   where m.tipo = 'contagem' and m.quantidade <> 0 and m.alerta_enviado_em is null and m.criado_em > now() - interval '6 hours'
$$;

create or replace function public.marcar_alertas_estoque(p_movimentos uuid[]) returns void
language sql security definer set search_path = public as $$
  update public.movimentos_estoque set alerta_enviado_em = now() where id = any (p_movimentos) and alerta_enviado_em is null;
$$;

revoke execute on function public.ligar_estoque(uuid, uuid, text, public.modo_estoque, numeric),
  public.movimentar_estoque(uuid, public.tipo_movimento, numeric, text, text, date, text, text),
  public.abrir_frasco(uuid), public.contar_estoque(uuid, numeric, text), public.encerrar_lote(uuid, text),
  public.editar_item_estoque(uuid, text, smallint, boolean), public.estoque_resumo(),
  public.alertas_estoque_pendentes(), public.marcar_alertas_estoque(uuid[])
  from public, anon;
grant execute on function public.ligar_estoque(uuid, uuid, text, public.modo_estoque, numeric),
  public.movimentar_estoque(uuid, public.tipo_movimento, numeric, text, text, date, text, text),
  public.abrir_frasco(uuid), public.contar_estoque(uuid, numeric, text), public.encerrar_lote(uuid, text),
  public.editar_item_estoque(uuid, text, smallint, boolean), public.estoque_resumo()
  to authenticated, service_role;
revoke execute on function public.alertas_estoque_pendentes(), public.marcar_alertas_estoque(uuid[]) from authenticated;
grant execute on function public.alertas_estoque_pendentes(), public.marcar_alertas_estoque(uuid[]) to service_role;

-- ===== supabase/migrations/20261210000011_estoque_lotes.sql =====
-- Estoque: bloqueia entrada de lote vencido e permite dar baixa direto no lote.
set check_function_bodies = off;

alter table public.movimentos_estoque add column lote_ref uuid references public.movimentos_estoque (id);

-- Entrada, perda, devolução ou ajuste. Quantidade sempre positiva; o sinal vem do tipo.
create or replace function public.movimentar_estoque(
  p_item uuid, p_tipo public.tipo_movimento, p_quantidade numeric, p_origem text,
  p_lote text, p_validade date, p_motivo text, p_arquivo text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_qtd numeric;
begin
  if not public.pode_cadastrar_receita() then
    raise exception 'Só a enfermeira ou o supervisor mexe no estoque' using errcode = '42501';
  end if;
  if not exists (select 1 from public.estoque_itens where id = p_item) then
    raise exception 'Item não encontrado' using errcode = 'P0001';
  end if;
  if coalesce(p_quantidade, 0) <= 0 then raise exception 'Informe a quantidade' using errcode = 'P0001'; end if;
  if p_tipo = 'entrada' then
    if p_origem is null then raise exception 'Informe de onde veio (farmácia ou família)' using errcode = 'P0001'; end if;
    if p_validade is not null and p_validade < (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'Este lote já está vencido (%). Remédio vencido não pode entrar no estoque.', to_char(p_validade, 'DD/MM/YYYY')
        using errcode = 'P0001';
    end if;
    v_qtd := p_quantidade;
  elsif p_tipo in ('perda', 'devolucao') then
    if length(trim(coalesce(p_motivo, ''))) = 0 then raise exception 'Informe o motivo' using errcode = 'P0001'; end if;
    v_qtd := -p_quantidade;
  else
    raise exception 'Tipo de movimento inválido aqui' using errcode = 'P0001';
  end if;
  if p_arquivo is not null and split_part(p_arquivo, '/', 1) <> 'estoque' then
    raise exception 'Arquivo inválido' using errcode = 'P0001';
  end if;
  insert into public.movimentos_estoque (item_id, tipo, quantidade, origem, lote, validade, motivo, arquivo, registrado_por)
  values (p_item, p_tipo, v_qtd, case when p_tipo = 'entrada' then p_origem end, nullif(trim(p_lote), ''),
          case when p_tipo = 'entrada' then p_validade end, nullif(trim(p_motivo), ''), p_arquivo, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Dá baixa num lote (vencido, estragado ou devolvido): registra a saída com o lote e tira o lote da lista de validade.
create or replace function public.baixar_lote(p_movimento uuid, p_quantidade numeric, p_motivo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_lote public.movimentos_estoque;
  v_id uuid;
  v_motivo text := coalesce(nullif(trim(p_motivo), ''), 'Lote vencido, descartado');
begin
  if not public.pode_cadastrar_receita() then
    raise exception 'Só a enfermeira ou o supervisor mexe no estoque' using errcode = '42501';
  end if;
  select * into v_lote from public.movimentos_estoque where id = p_movimento and tipo = 'entrada';
  if v_lote.id is null then raise exception 'Lote não encontrado' using errcode = 'P0001'; end if;
  if exists (select 1 from public.lotes_encerrados where movimento_id = p_movimento) then
    raise exception 'Este lote já teve baixa' using errcode = 'P0001';
  end if;
  if coalesce(p_quantidade, -1) < 0 then raise exception 'Informe a quantidade' using errcode = 'P0001'; end if;
  if p_quantidade > 0 then
    insert into public.movimentos_estoque (item_id, tipo, quantidade, lote, validade, motivo, lote_ref, registrado_por)
    values (v_lote.item_id, 'perda', -p_quantidade, v_lote.lote, null, v_motivo, p_movimento, auth.uid())
    returning id into v_id;
  end if;
  insert into public.lotes_encerrados (movimento_id, motivo, encerrado_por) values (p_movimento, v_motivo, auth.uid());
  return v_id;
end $$;

revoke execute on function public.baixar_lote(uuid, numeric, text) from public, anon;
grant execute on function public.baixar_lote(uuid, numeric, text) to authenticated, service_role;

-- ===== supabase/seed.sql =====
-- Áreas iniciais da ILPI. Ajuste os nomes pela tela de administração.
insert into public.areas (nome) values
  ('Higiene e banho'),
  ('Cozinha'),
  ('Limpeza'),
  ('Enfermagem'),
  ('Lavanderia')
on conflict (nome) do nothing;

-- ===== supabase/migrations/20261210000012_admissao.sql =====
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

-- ===== supabase/migrations/20261210000013_braden.sql =====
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

-- ===== supabase/migrations/20261210000014_pia.sql =====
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

-- ===== supabase/migrations/20261210000015_cuidados.sql =====
-- Fase 3, parte 3: registros do dia (alimentação, hidratação, banho e higiene, mudança de
-- decúbito) e atividades. Substituem as planilhas de papel da ILPI.
--
-- Regras:
--   * Qualquer pessoa da equipe com login ativo registra os cuidados; todos da equipe leem
--     (o cuidador precisa ver o que o colega do turno já fez).
--   * Registros são só inserção (funcionam offline com client_id); correção = novo registro,
--     e para alimentação vale o último registro da refeição no dia.
--   * Meta de água e indicação de decúbito: a enfermeira (ou gestor) define por residente.
--     Sem meta, vale 1.500 mL.
--   * Pele alterada no banho ou no decúbito abre uma intercorrência "Lesão de pele" no
--     prontuário (que já avisa supervisor e enfermeira).
--   * Atividades: a enfermeira (ou gestor) lança a atividade e a participação de cada residente.
--   * Avisos: aceitação abaixo de 50% avisa a nutricionista; às 18h, quem não bateu a meta de
--     água avisa a enfermeira (um aviso por dia com a quantidade).

set check_function_bodies = off;

create table public.metas_cuidado (
  residente_id uuid primary key references public.residentes (id),
  meta_agua_ml smallint not null default 1500 check (meta_agua_ml between 300 and 4000),
  decubito_horas smallint check (decubito_horas between 1 and 6), -- vazio = sem indicação
  atualizado_por uuid references public.perfis (id) default auth.uid(),
  atualizado_em timestamptz not null default now()
);
create trigger metas_cuidado_carimbo before insert or update on public.metas_cuidado
  for each row execute function public.ficha_carimbo();

create or replace function public.meta_agua(p_residente uuid) returns smallint
language sql stable security definer set search_path = public as $$
  select coalesce((select meta_agua_ml from public.metas_cuidado where residente_id = p_residente), 1500::smallint)
$$;

create table public.registros_alimentacao (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  residente_id uuid not null references public.residentes (id),
  dia date not null,
  refeicao public.refeicao not null,
  aceitacao smallint not null check (aceitacao in (0, 25, 50, 75, 100)),
  observacao text,
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  registrado_em timestamptz not null default now(),
  alerta_enviado_em timestamptz
);
create index registros_alimentacao_dia on public.registros_alimentacao (dia, residente_id);

create table public.registros_hidratacao (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  residente_id uuid not null references public.residentes (id),
  momento timestamptz not null,
  ml smallint not null check (ml between 10 and 1500),
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  registrado_em timestamptz not null default now()
);
create index registros_hidratacao_momento on public.registros_hidratacao (momento, residente_id);

create table public.registros_higiene (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  residente_id uuid not null references public.residentes (id),
  momento timestamptz not null,
  tipo text not null check (tipo in ('aspersao', 'leito', 'parcial')),
  higiene_oral boolean not null default false,
  unhas boolean not null default false,
  troca_roupa boolean not null default false,
  pele_alterada boolean not null default false,
  pele_obs text,
  observacao text,
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  registrado_em timestamptz not null default now(),
  constraint pele_descrita check (not pele_alterada or length(trim(coalesce(pele_obs, ''))) > 0)
);
create index registros_higiene_momento on public.registros_higiene (momento, residente_id);

create table public.registros_decubito (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  residente_id uuid not null references public.residentes (id),
  momento timestamptz not null,
  posicao text not null check (posicao in ('DD', 'DLE', 'DLD', 'DV', 'SENT')),
  pele_alterada boolean not null default false,
  pele_obs text,
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  registrado_em timestamptz not null default now(),
  constraint pele_descrita check (not pele_alterada or length(trim(coalesce(pele_obs, ''))) > 0)
);
create index registros_decubito_momento on public.registros_decubito (momento, residente_id);

-- Hora informada pelo celular (pode ter sido offline), nunca no futuro.
create or replace function public.cuidado_hora() returns trigger
language plpgsql as $$
begin
  new.momento := least(new.momento, now() + interval '5 minutes');
  return new;
end $$;
create trigger hidratacao_hora before insert on public.registros_hidratacao for each row execute function public.cuidado_hora();
create trigger higiene_hora before insert on public.registros_higiene for each row execute function public.cuidado_hora();
create trigger decubito_hora before insert on public.registros_decubito for each row execute function public.cuidado_hora();

-- Pele alterada vira intercorrência no prontuário.
create or replace function public.cuidado_pele_intercorrencia() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.pele_alterada then
    insert into public.registros_prontuario (client_id, residente_id, tipo, categoria, texto, ocorrido_em, registrado_por)
    values (gen_random_uuid(), new.residente_id, 'intercorrencia', 'Lesão de pele',
      case tg_table_name when 'registros_higiene' then 'Observado no banho: ' else 'Observado na mudança de decúbito: ' end || new.pele_obs,
      new.momento, new.registrado_por);
  end if;
  return new;
end $$;
create trigger higiene_pele after insert on public.registros_higiene for each row execute function public.cuidado_pele_intercorrencia();
create trigger decubito_pele after insert on public.registros_decubito for each row execute function public.cuidado_pele_intercorrencia();

-- ---------------------------------------------------------------------------
-- Atividades
-- ---------------------------------------------------------------------------
create table public.atividades (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(trim(titulo)) > 0),
  tipo text not null check (tipo in ('fisica', 'cognitiva', 'recreativa', 'religiosa', 'outra')),
  realizada_em timestamptz not null,
  observacao text,
  registrado_por uuid not null default auth.uid() references public.perfis (id),
  criado_em timestamptz not null default now()
);
create index atividades_quando on public.atividades (realizada_em desc);

create table public.atividade_participacoes (
  atividade_id uuid not null references public.atividades (id) on delete cascade,
  residente_id uuid not null references public.residentes (id),
  participou boolean not null,
  motivo text,
  engajamento text check (engajamento in ('baixo', 'medio', 'alto')),
  observacao text,
  primary key (atividade_id, residente_id),
  constraint engajamento_so_quem_participou check (participou or engajamento is null)
);

-- ---------------------------------------------------------------------------
-- Avisos no celular
-- ---------------------------------------------------------------------------
create table public.cuidados_avisos (
  chave text primary key,
  enviado_em timestamptz not null default now()
);

create or replace function public.alertas_cuidados_pendentes()
returns table (chave text, residente_id uuid, titulo text, corpo text, url text, perfil_id uuid)
language sql stable security definer set search_path = public as $$
  -- Refeição com aceitação abaixo de 50% (último registro da refeição) → nutricionista.
  with ultima as (
    select distinct on (a.residente_id, a.dia, a.refeicao) a.*
      from public.registros_alimentacao a
     where a.dia >= (now() at time zone 'America/Sao_Paulo')::date - 1
     order by a.residente_id, a.dia, a.refeicao, a.registrado_em desc
  ),
  hoje as (select (now() at time zone 'America/Sao_Paulo') as t),
  agua as (
    select r.id, coalesce(sum(h.ml), 0) as total, public.meta_agua(r.id) as meta
      from public.residentes r
      left join public.registros_hidratacao h
        on h.residente_id = r.id and (h.momento at time zone 'America/Sao_Paulo')::date = (select t::date from hoje)
     where r.ativo
     group by r.id
  ),
  abaixo as (select count(*)::int as qtd from agua where total < meta)
  select 'alim-' || u.id::text, u.residente_id, 'Aceitação baixa: ' || r.nome,
         u.aceitacao || '% ' || case u.refeicao when 'cafe' then 'no café da manhã' when 'colacao' then 'na colação'
           when 'almoco' then 'no almoço' when 'lanche' then 'no lanche' when 'jantar' then 'no jantar' else 'na ceia' end
           || coalesce('. ' || u.observacao, ''),
         '/cuidados/' || u.residente_id::text, p.id
    from ultima u
    join public.residentes r on r.id = u.residente_id
    join public.perfis p on p.ativo and p.nutricionista
   where u.aceitacao < 50 and u.alerta_enviado_em is null
  union all
  select 'agua-' || (h.t::date)::text, null::uuid, 'Hidratação abaixo da meta',
         a.qtd || case when a.qtd = 1 then ' residente não bateu' else ' residentes não bateram' end || ' a meta de água hoje.',
         '/cuidados', p.id
    from hoje h, abaixo a
    join public.perfis p on p.ativo and p.aprova_receitas
   where h.t::time >= '18:00' and a.qtd > 0
     and not exists (select 1 from public.cuidados_avisos v where v.chave = 'agua-' || (h.t::date)::text)
$$;

create or replace function public.marcar_alertas_cuidados(p_chaves text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.registros_alimentacao set alerta_enviado_em = now()
   where 'alim-' || id::text = any (p_chaves) and alerta_enviado_em is null;
  insert into public.cuidados_avisos (chave)
  select c from unnest(p_chaves) c where c like 'agua-%' on conflict do nothing;
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.metas_cuidado enable row level security;
alter table public.registros_alimentacao enable row level security;
alter table public.registros_hidratacao enable row level security;
alter table public.registros_higiene enable row level security;
alter table public.registros_decubito enable row level security;
alter table public.atividades enable row level security;
alter table public.atividade_participacoes enable row level security;
alter table public.cuidados_avisos enable row level security;

create policy metas_ver on public.metas_cuidado for select to authenticated using (public.meu_papel() is not null);
create policy metas_editar on public.metas_cuidado for all to authenticated
  using (public.pode_editar_ficha()) with check (public.pode_editar_ficha());

create policy alimentacao_ver on public.registros_alimentacao for select to authenticated using (public.meu_papel() is not null);
create policy alimentacao_criar on public.registros_alimentacao for insert to authenticated
  with check (public.meu_papel() is not null and registrado_por = auth.uid());
create policy hidratacao_ver on public.registros_hidratacao for select to authenticated using (public.meu_papel() is not null);
create policy hidratacao_criar on public.registros_hidratacao for insert to authenticated
  with check (public.meu_papel() is not null and registrado_por = auth.uid());
create policy higiene_ver on public.registros_higiene for select to authenticated using (public.meu_papel() is not null);
create policy higiene_criar on public.registros_higiene for insert to authenticated
  with check (public.meu_papel() is not null and registrado_por = auth.uid());
create policy decubito_ver on public.registros_decubito for select to authenticated using (public.meu_papel() is not null);
create policy decubito_criar on public.registros_decubito for insert to authenticated
  with check (public.meu_papel() is not null and registrado_por = auth.uid());

create policy atividades_ver on public.atividades for select to authenticated using (public.meu_papel() is not null);
create policy atividades_criar on public.atividades for insert to authenticated
  with check (public.pode_editar_ficha() and registrado_por = auth.uid());
create policy participacoes_ver on public.atividade_participacoes for select to authenticated using (public.meu_papel() is not null);
create policy participacoes_criar on public.atividade_participacoes for insert to authenticated
  with check (public.pode_editar_ficha());

grant select, insert, update on public.metas_cuidado to authenticated;
grant select, insert on public.registros_alimentacao, public.registros_hidratacao, public.registros_higiene,
  public.registros_decubito, public.atividades, public.atividade_participacoes to authenticated;
grant all on public.metas_cuidado, public.registros_alimentacao, public.registros_hidratacao, public.registros_higiene,
  public.registros_decubito, public.atividades, public.atividade_participacoes, public.cuidados_avisos to service_role;
revoke execute on function public.alertas_cuidados_pendentes(), public.marcar_alertas_cuidados(text[]),
  public.cuidado_pele_intercorrencia(), public.cuidado_hora() from public, anon, authenticated;
grant execute on function public.alertas_cuidados_pendentes(), public.marcar_alertas_cuidados(text[]) to service_role;
grant execute on function public.meta_agua(uuid) to authenticated, service_role;

-- ===== supabase/migrations/20261210000016_vacinas.sql =====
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

-- ===== supabase/migrations/20261210000017_indicadores.sql =====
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

-- ===== supabase/migrations/20261210000018_pais.sql =====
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

-- ===== supabase/migrations/20261210000019_contingencia.sql =====
-- Fase 3, parte 6b: Plano de Contingência para Emergências.
-- Um plano por ILPI, revisado todo ano. Toda a equipe pode ler (precisa saber o que fazer);
-- só a enfermeira RT e o administrador alteram. A lista de evacuação sai do sistema.

create table public.plano_contingencia (
  id boolean primary key default true check (id),
  versao text not null default '1.0',
  -- {ponto_encontro, coordenador, substituto, recursos, contatos: [{nome, telefone}],
  --  cenarios: {id: {acoes, responsavel}}, outros_cenarios}
  dados jsonb not null default '{}',
  revisado_em date not null default (now() at time zone 'America/Sao_Paulo')::date,
  proxima_revisao date not null,
  simulado_em date,
  atualizado_por uuid references public.perfis (id) default auth.uid(),
  atualizado_em timestamptz not null default now(),
  check (proxima_revisao > revisado_em)
);

create or replace function public.contingencia_carimbo() returns trigger
language plpgsql as $$
begin
  new.atualizado_por := auth.uid();
  new.atualizado_em := now();
  return new;
end $$;
create trigger plano_contingencia_carimbo before update on public.plano_contingencia
  for each row execute function public.contingencia_carimbo();

-- Lista de evacuação: quem precisa de ajuda para sair primeiro (pela última avaliação de dependência).
create or replace function public.lista_evacuacao()
returns table (residente_id uuid, nome text, quarto text, grau smallint, locomocao text)
language sql stable security definer set search_path = public as $$
  select r.id, r.nome, r.quarto, r.grau_dependencia,
         coalesce(d.respostas ->> 'deambulacao', '')
    from public.residentes r
    left join lateral (
      select a.respostas from public.avaliacoes_dependencia a
       where a.residente_id = r.id order by a.avaliado_em desc, a.criado_em desc limit 1
    ) d on true
   where r.ativo and public.meu_papel() is not null
   order by case coalesce(d.respostas ->> 'deambulacao', '')
              when 'acamado' then 1 when 'cadeira' then 2 when 'ajuda' then 3 when 'equipamento' then 4 else 5 end,
            r.quarto nulls last, r.nome
$$;

alter table public.plano_contingencia enable row level security;
create policy contingencia_ver on public.plano_contingencia for select to authenticated using (public.meu_papel() is not null);
create policy contingencia_criar on public.plano_contingencia for insert to authenticated with check (public.pode_indicadores());
create policy contingencia_editar on public.plano_contingencia for update to authenticated using (public.pode_indicadores()) with check (public.pode_indicadores());
grant select, insert, update on public.plano_contingencia to authenticated;
grant all on public.plano_contingencia to service_role;
revoke execute on function public.lista_evacuacao() from public, anon;
grant execute on function public.lista_evacuacao() to authenticated, service_role;

-- ===== supabase/migrations/20261210000020_documentos.sql =====
-- Fase 3, parte 6c: documentos da ILPI com validade (alvarás, bombeiros, dedetização, contratos...).
-- Regra do Alysson: todos os documentos ficam no sistema; só vê quem a RT liberar.
-- A enfermeira RT e o administrador sempre veem, cadastram e liberam o acesso.
-- Cada abertura de arquivo fica registrada. Aviso 30 dias antes de vencer e no vencimento.

alter table public.perfis add column ve_documentos boolean not null default false;

create or replace function public.pode_ver_documentos() returns boolean
language sql stable security definer set search_path = public as $$
  select public.pode_indicadores()
      or coalesce((select ve_documentos from public.perfis where id = auth.uid() and ativo), false)
$$;

create table public.documentos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (length(trim(tipo)) > 0),
  nome text not null check (length(trim(nome)) > 0),
  numero text,
  orgao text,
  emitido_em date,
  validade date,
  arquivo text,
  observacao text,
  ativo boolean not null default true,
  renovado_de uuid references public.documentos (id),
  criado_por uuid references public.perfis (id) default auth.uid(),
  criado_em timestamptz not null default now(),
  check (validade is null or emitido_em is null or validade >= emitido_em)
);
create index documentos_ativos on public.documentos (validade) where ativo;

-- Ao renovar, o documento anterior sai da lista (fica no histórico).
create or replace function public.documento_renovado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.renovado_de is not null then
    update public.documentos set ativo = false where id = new.renovado_de;
  end if;
  return new;
end $$;
create trigger documentos_renovar after insert on public.documentos
  for each row execute function public.documento_renovado();

create table public.documentos_acessos (
  id bigint generated always as identity primary key,
  documento_id uuid not null references public.documentos (id),
  perfil_id uuid not null references public.perfis (id) default auth.uid(),
  em timestamptz not null default now()
);

-- A RT libera ou tira o acesso de alguém da equipe.
create or replace function public.liberar_documentos(p_perfil uuid, p_liberar boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode_indicadores() then
    raise exception 'Só a enfermeira RT ou o administrador libera o acesso aos documentos' using errcode = '42501';
  end if;
  update public.perfis set ve_documentos = p_liberar where id = p_perfil;
end $$;

create or replace function public.equipe_documentos()
returns table (id uuid, nome text, papel public.papel, ve_documentos boolean, sempre boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.papel, p.ve_documentos, (p.papel = 'admin' or p.aprova_receitas)
    from public.perfis p
   where p.ativo and public.pode_indicadores()
   order by p.nome
$$;

-- Avisos: vence em 30 dias e venceu (para a RT e o admin).
create or replace function public.alertas_documentos_pendentes()
returns table (chave text, titulo text, corpo text, url text, perfil_id uuid)
language sql stable security definer set search_path = public as $$
  with quem as (select id from public.perfis where ativo and (papel = 'admin' or aprova_receitas)),
  hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  avisos as (
    select 'doc-' || x.id::text || case when x.validade < h.d then '-venc' else '-30' end as chave,
           case when x.validade < h.d then 'Documento vencido: ' else 'Documento vence em breve: ' end || x.nome as titulo,
           'Validade ' || to_char(x.validade, 'DD/MM/YYYY') || '. Renove e anexe o novo no sistema.' as corpo
      from public.documentos x cross join hoje h
     where x.ativo and x.validade is not null and x.validade <= h.d + 30
  )
  select a.chave, a.titulo, a.corpo, '/documentos', q.id
    from avisos a cross join quem q
   where not exists (select 1 from public.cuidados_avisos v where v.chave = a.chave)
$$;

create or replace function public.marcar_alertas_documentos(p_chaves text[]) returns void
language sql security definer set search_path = public as $$
  insert into public.cuidados_avisos (chave) select c from unnest(p_chaves) c where c like 'doc-%' on conflict do nothing
$$;

alter table public.documentos enable row level security;
alter table public.documentos_acessos enable row level security;
create policy documentos_inst_ver on public.documentos for select to authenticated using (public.pode_ver_documentos());
create policy documentos_inst_criar on public.documentos for insert to authenticated
  with check (public.pode_indicadores() and criado_por = auth.uid());
create policy documentos_inst_editar on public.documentos for update to authenticated
  using (public.pode_indicadores()) with check (public.pode_indicadores());
create policy documentos_acessos_criar on public.documentos_acessos for insert to authenticated
  with check (perfil_id = auth.uid() and public.pode_ver_documentos());
create policy documentos_acessos_ver on public.documentos_acessos for select to authenticated using (public.pode_indicadores());

grant select, insert, update on public.documentos to authenticated;
grant select, insert on public.documentos_acessos to authenticated;
grant all on public.documentos, public.documentos_acessos to service_role;
revoke execute on function public.alertas_documentos_pendentes(), public.marcar_alertas_documentos(text[]) from public, anon, authenticated;
grant execute on function public.alertas_documentos_pendentes(), public.marcar_alertas_documentos(text[]) to service_role;
revoke execute on function public.liberar_documentos(uuid, boolean), public.equipe_documentos() from public, anon;
grant execute on function public.liberar_documentos(uuid, boolean), public.equipe_documentos(), public.pode_ver_documentos() to authenticated;

-- Arquivos num bucket próprio (o bucket "documentos" é aberto aos gestores).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('institucional', 'institucional', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
create policy institucional_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'institucional' and public.pode_indicadores());
create policy institucional_ver on storage.objects for select to authenticated
  using (bucket_id = 'institucional' and public.pode_ver_documentos());

-- ===== supabase/migrations/20261210000021_familia.sql =====
-- Fase 3, parte 6d: mensagens para a família pelo WhatsApp (sem login da família, sem custo).
-- O sistema monta o texto e abre o WhatsApp do celular de quem envia; aqui fica só o registro
-- de que a mensagem foi preparada (comunicação com a família, RDC 502 art. 42).

create table public.familia_mensagens (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid references public.residentes (id),
  tipo text not null check (tipo in ('resumo', 'intercorrencia', 'aviso', 'visita', 'livre')),
  destinatario text,
  telefone text not null,
  texto text not null check (length(trim(texto)) > 0),
  registro_id uuid references public.registros_prontuario (id),
  enviado_por uuid not null default auth.uid() references public.perfis (id),
  em timestamptz not null default now()
);
create index familia_mensagens_residente on public.familia_mensagens (residente_id, em desc);

alter table public.familia_mensagens enable row level security;
create policy familia_ver on public.familia_mensagens for select to authenticated using (public.pode_editar_ficha());
create policy familia_criar on public.familia_mensagens for insert to authenticated
  with check (public.pode_editar_ficha() and enviado_por = auth.uid());
grant select, insert on public.familia_mensagens to authenticated;
grant all on public.familia_mensagens to service_role;
