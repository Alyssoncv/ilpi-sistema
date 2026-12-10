-- Estoque: ligação com a prescrição, baixa automática, frascos, contagem, aviso para pedir.
\set QUIET on
\o /dev/null

set role authenticated;
-- Prescrição nova (ativa) para o teste: 1 comprimido 2x ao dia.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
insert into public.prescricoes (id, residente_id, medicamento, dose, horarios, inicio) values
  ('62000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Atenolol 25 mg', '1 comprimido',
   array['08:00'::time, '20:00'::time], '2026-12-01'),
  ('62000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'Lactulose', '15 ml',
   array['08:00'::time], '2026-12-01');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select public.aprovar_prescricao('62000000-0000-0000-0000-000000000001');
select public.aprovar_prescricao('62000000-0000-0000-0000-000000000002');

-- 1. Cuidadora não mexe no estoque; supervisora liga e dá entrada.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
do $$
begin
  begin
    perform public.ligar_estoque('62000000-0000-0000-0000-000000000001', null, 'Atenolol', 'unidade', 1);
    raise exception 'cuidadora ligou estoque';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$
declare v_item uuid; v_frasco uuid; r record;
begin
  begin
    perform public.ligar_estoque('62000000-0000-0000-0000-000000000001', null, 'Atenolol', 'unidade', null);
    raise exception 'aceitou sem quantidade por dose';
  exception when raise_exception then null;
  end;
  v_item := public.ligar_estoque('62000000-0000-0000-0000-000000000001', null, 'Atenolol 25 mg comprimido', 'unidade', 1);
  v_frasco := public.ligar_estoque('62000000-0000-0000-0000-000000000002', null, 'Lactulose frasco 120 ml', 'frasco', null);
  perform set_config('teste.item', v_item::text, false);
  perform set_config('teste.frasco', v_frasco::text, false);
  begin
    perform public.movimentar_estoque(v_item, 'entrada', 30, null, null, null, null, null);
    raise exception 'entrada sem origem';
  exception when raise_exception then null;
  end;
  perform public.movimentar_estoque(v_item, 'entrada', 30, 'farmacia', 'L123', (current_date + 20), null, null);
  perform public.movimentar_estoque(v_frasco, 'entrada', 2, 'familia', null, null, null, null);
  select * into r from public.estoque_resumo() where item_id = v_item;
  if r.saldo <> 30 or r.consumo_dia <> 2 or r.dias_restantes <> 15 or r.pedir then
    raise exception 'resumo errado: saldo % consumo % dias % pedir %', r.saldo, r.consumo_dia, r.dias_restantes, r.pedir;
  end if;
  if r.proxima_validade <> current_date + 20 then raise exception 'validade não aparece'; end if;
end $$;

-- 2. Cada "Dado" desconta; recusa não desconta.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
select public.registrar_dose('71000000-0000-0000-0000-000000000001', '62000000-0000-0000-0000-000000000001',
                             '2026-12-09 11:00:00+00', 'dado', null, null, null);
select public.registrar_dose('71000000-0000-0000-0000-000000000002', '62000000-0000-0000-0000-000000000001',
                             '2026-12-09 23:00:00+00', 'recusado', 'Dormindo', null, null);
-- Abre um frasco de lactulose.
select public.abrir_frasco(current_setting('teste.frasco')::uuid);
do $$
declare r record;
begin
  select * into r from public.estoque_resumo() where item_id = current_setting('teste.item')::uuid;
  if r.saldo <> 29 then raise exception 'esperava 29, ficou %', r.saldo; end if;
  select * into r from public.estoque_resumo() where item_id = current_setting('teste.frasco')::uuid;
  if r.saldo <> 1 or r.pedir then raise exception 'frasco: saldo % pedir %', r.saldo, r.pedir; end if;
end $$;
select public.abrir_frasco(current_setting('teste.frasco')::uuid);
do $$
begin
  if not (select pedir from public.estoque_resumo() where item_id = current_setting('teste.frasco')::uuid) then
    raise exception 'abriu o último frasco e não pediu';
  end if;
end $$;

-- 3. Perda leva o saldo para perto do fim => pedir. Contagem com diferença exige motivo e alerta.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
do $$
declare v_item uuid := current_setting('teste.item')::uuid; d numeric;
begin
  perform public.movimentar_estoque(v_item, 'perda', 16, null, null, null, 'Caiu no chão', null);
  if not (select pedir from public.estoque_resumo() where item_id = v_item) then
    raise exception '13 comprimidos a 2/dia = 6 dias: deveria pedir';
  end if;
  begin
    perform public.contar_estoque(v_item, 12, null);
    raise exception 'contagem diferente sem motivo';
  exception when raise_exception then
    if sqlerrm not like '%Explique%' then raise; end if;
  end;
  d := public.contar_estoque(v_item, 12, 'Não achamos 1 comprimido');
  if d <> -1 then raise exception 'diferença errada %', d; end if;
  if (select saldo from public.estoque_resumo() where item_id = v_item) <> 12 then raise exception 'saldo não ajustou'; end if;
  if (select ultima_contagem from public.estoque_resumo() where item_id = v_item) is null then raise exception 'contagem não registrada'; end if;
end $$;
reset role;
set role service_role;
do $$
begin
  -- Enfermeira contou: alerta só para a supervisora.
  if (select count(*) from public.alertas_estoque_pendentes()) <> 1 then
    raise exception 'esperava 1 alerta de contagem, veio %', (select count(*) from public.alertas_estoque_pendentes());
  end if;
  perform public.marcar_alertas_estoque(array(select movimento_id from public.alertas_estoque_pendentes()));
  if exists (select 1 from public.alertas_estoque_pendentes()) then raise exception 'alerta repetido'; end if;
end $$;
reset role;

-- 4. Movimentos não mudam.
do $$
begin
  begin
    update public.movimentos_estoque set quantidade = 100;
    raise exception 'movimento alterado';
  exception when insufficient_privilege then null;
  end;
end $$;

\echo 'test_fase2c_estoque: todos os testes passaram'
