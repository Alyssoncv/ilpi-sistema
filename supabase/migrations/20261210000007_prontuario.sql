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
