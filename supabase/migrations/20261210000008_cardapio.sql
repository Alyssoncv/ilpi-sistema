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
