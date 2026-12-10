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
