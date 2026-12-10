-- Indicadores RDC 502 e eventos sentinela.
\set QUIET on
\o /dev/null
insert into public.residentes_ficha (residente_id, data_entrada) values ('20000000-0000-0000-0000-000000000001', '2025-01-10')
  on conflict (residente_id) do update set data_entrada = excluded.data_entrada;
set role authenticated;

-- Cuidadora registra queda com lesão: abre evento sentinela sozinho.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
insert into public.registros_prontuario (client_id, residente_id, tipo, categoria, texto, ocorrido_em)
values (gen_random_uuid(), '20000000-0000-0000-0000-000000000001', 'intercorrencia', 'Queda com lesão', 'Caiu no banheiro, corte na testa', '2026-11-05 10:00-03');
insert into public.registros_prontuario (client_id, residente_id, tipo, categoria, texto, ocorrido_em)
values (gen_random_uuid(), '20000000-0000-0000-0000-000000000001', 'intercorrencia', 'Escabiose', 'Lesões nas mãos', '2026-11-07 10:00-03');
do $$
begin
  if (select count(*) from public.eventos_sentinela) <> 0 then raise exception 'cuidadora vê sentinela'; end if;
  begin
    perform public.indicadores_sugeridos('2026-11-01');
    raise exception 'cuidadora vê indicadores';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Supervisor também não vê.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$
begin
  if (select count(*) from public.eventos_sentinela) <> 0 then raise exception 'supervisor vê sentinela'; end if;
  begin
    insert into public.indicadores_mensais (mes, residentes_dia15) values ('2026-10-01', 40);
    raise exception 'supervisor fechou mês';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Enfermeira vê, completa o evento e fecha o mês.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
do $$
declare s record;
begin
  if (select count(*) from public.eventos_sentinela where tipo = 'queda_lesao' and registro_id is not null) <> 1 then
    raise exception 'sentinela não criado';
  end if;
  update public.eventos_sentinela set local = 'Banheiro', encaminhamento = 'samu',
    comunicacoes = '{"vigilancia": {"quando": "2026-11-05T11:00", "meio": "telefone"}}', residente_id = gen_random_uuid();
  if (select atualizado_por from public.eventos_sentinela) <> '00000000-0000-0000-0000-0000000000f1' then raise exception 'sem carimbo'; end if;
  if (select residente_id from public.eventos_sentinela) <> '20000000-0000-0000-0000-000000000001' then raise exception 'trocou residente'; end if;
  select * into s from public.indicadores_sugeridos('2026-11-01');
  if s.quedas_lesao <> 1 or s.escabiose <> 1 or s.diarreia <> 0 or s.tentativas_suicidio <> 0 then
    raise exception 'sugestão errada: %', s;
  end if;
  if s.residentes_dia15 < 1 then raise exception 'residentes dia 15: %', s.residentes_dia15; end if;
  begin
    insert into public.indicadores_mensais (mes, residentes_dia15) values ('2026-11-02', 40);
    raise exception 'mês sem ser dia 1';
  exception when check_violation then null;
  end;
end $$;
insert into public.indicadores_mensais (mes, residentes_dia15, quedas_lesao, escabiose, todos_notificados)
values ('2026-11-01', 40, 1, 1, true);
update public.indicadores_mensais set enviado_em = '2026-12-05', protocolo = 'GO-123' where mes = '2026-11-01';

-- Óbito conta no mês da saída e sai da contagem do dia 15 seguinte.
reset role;
update public.residentes set saida_tipo = 'obito', saida_data = '2026-11-20', ativo = false where id = '20000000-0000-0000-0000-000000000001';
set role authenticated;
do $$
declare s record; d record;
begin
  select * into s from public.indicadores_sugeridos('2026-11-01');
  select * into d from public.indicadores_sugeridos('2026-12-01');
  if s.obitos <> 1 then raise exception 'óbito não contou'; end if;
  if d.residentes_dia15 <> s.residentes_dia15 - 1 then raise exception 'saída não tirou do dia 15: % %', s.residentes_dia15, d.residentes_dia15; end if;
end $$;
reset role;
update public.residentes set saida_tipo = null, saida_data = null, ativo = true where id = '20000000-0000-0000-0000-000000000001';
do $$
begin
  begin
    update public.residentes set saida_tipo = 'alta' where id = '20000000-0000-0000-0000-000000000001';
    raise exception 'saída sem data';
  exception when check_violation then null;
  end;
end $$;
-- Aviso do evento sentinela vai para admin e enfermeira, uma vez.
do $$
declare n int;
begin
  select count(*) into n from public.alertas_indicadores_pendentes() where chave like 'sent-%';
  if n < 2 then raise exception 'aviso sentinela: %', n; end if;
  perform public.marcar_alertas_indicadores(array(select chave from public.alertas_indicadores_pendentes()));
  if exists (select 1 from public.alertas_indicadores_pendentes() where chave like 'sent-%') then raise exception 'aviso repetido'; end if;
end $$;
delete from public.eventos_sentinela;
delete from public.indicadores_mensais;

\echo 'test_fase3f_indicadores: todos os testes passaram'
