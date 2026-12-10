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
