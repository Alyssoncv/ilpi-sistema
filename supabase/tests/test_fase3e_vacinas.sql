-- Vacinação.
\set QUIET on
\o /dev/null
set role authenticated;

-- Enfermeira registra dose, recusa e caderneta.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
insert into public.vacinas_registros (residente_id, vacina, data, dose, lote) values ('20000000-0000-0000-0000-000000000001', 'influenza', '2026-04-15', 'anual', 'L123');
insert into public.vacinas_registros (residente_id, vacina, situacao, data, observacao) values ('20000000-0000-0000-0000-000000000001', 'covid', 'recusa', '2026-05-01', 'Família recusou');
insert into public.vacinas_caderneta (residente_id, conferida_em) values ('20000000-0000-0000-0000-000000000001', '2026-12-10');
do $$
begin
  begin
    insert into public.vacinas_registros (residente_id, vacina, data) values ('20000000-0000-0000-0000-000000000001', 'outra', '2026-05-01');
    raise exception 'outra sem nome';
  exception when check_violation then null;
  end;
  begin
    insert into public.vacinas_registros (residente_id, vacina, data) values ('20000000-0000-0000-0000-000000000001', 'dt', current_date + 10);
    raise exception 'data no futuro';
  exception when check_violation then null;
  end;
  if (select conferida_por from public.vacinas_caderneta) <> '00000000-0000-0000-0000-0000000000f1' then raise exception 'sem carimbo'; end if;
end $$;

-- Cuidadora que dá medicação vê, mas não registra.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
do $$
begin
  if (select count(*) from public.vacinas_registros) <> 2 then raise exception 'não vê vacinas'; end if;
  begin
    insert into public.vacinas_registros (residente_id, vacina, data) values ('20000000-0000-0000-0000-000000000001', 'dt', '2026-01-01');
    raise exception 'cuidadora registrou vacina';
  exception when insufficient_privilege then null;
  end;
  delete from public.vacinas_registros;
  if (select count(*) from public.vacinas_registros) <> 2 then raise exception 'cuidadora apagou'; end if;
end $$;

\echo 'test_fase3e_vacinas: todos os testes passaram'
