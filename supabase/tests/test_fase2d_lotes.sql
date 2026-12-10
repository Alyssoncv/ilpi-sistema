-- Lotes: entrada vencida bloqueada; baixa direta no lote.
\set QUIET on
\o /dev/null
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
do $$
declare v_item uuid := (select id from public.estoque_itens where nome = 'Atenolol 25 mg comprimido'); v_lote uuid; s numeric;
begin
  begin
    perform public.movimentar_estoque(v_item, 'entrada', 10, 'familia', 'VELHO', current_date - 1, null, null);
    raise exception 'aceitou lote vencido';
  exception when raise_exception then
    if sqlerrm not like '%vencido%' then raise; end if;
  end;
  v_lote := public.movimentar_estoque(v_item, 'entrada', 10, 'familia', 'L9', current_date + 10, null, null);
  select saldo into s from public.estoque_resumo() where item_id = v_item;
  perform public.baixar_lote(v_lote, 10, null);
  if (select saldo from public.estoque_resumo() where item_id = v_item) <> s - 10 then raise exception 'baixa não descontou'; end if;
  if not exists (select 1 from public.lotes_encerrados where movimento_id = v_lote) then raise exception 'lote não saiu da lista'; end if;
  if (select lote from public.movimentos_estoque where lote_ref = v_lote) <> 'L9' then raise exception 'baixa sem lote'; end if;
  begin
    perform public.baixar_lote(v_lote, 1, null);
    raise exception 'baixa dupla';
  exception when raise_exception then null;
  end;
end $$;
reset role;
\echo 'test_fase2d_lotes: todos os testes passaram'
