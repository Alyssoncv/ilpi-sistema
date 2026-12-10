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
