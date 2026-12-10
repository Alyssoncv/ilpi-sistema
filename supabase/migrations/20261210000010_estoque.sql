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
