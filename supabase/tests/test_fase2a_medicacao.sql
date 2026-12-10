-- Receitas, aprovação pela enfermeira e registro de doses.
\set QUIET on
\o /dev/null

-- Enfermeira (aprova receitas) e cuidadora que dá medicação.
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000f1'), ('00000000-0000-0000-0000-0000000000f2');
insert into public.perfis (id, nome, usuario, papel, aprova_receitas, da_medicacao) values
  ('00000000-0000-0000-0000-0000000000f1', 'Enf', 'enfermeira', 'colaborador', true, false),
  ('00000000-0000-0000-0000-0000000000f2', 'Cuida', 'cuidadora', 'colaborador', false, true);

set role authenticated;

-- 1. Bia (sem permissão) não vê nem cadastra medicação.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
do $$
begin
  begin
    insert into public.prescricoes (residente_id, medicamento, dose, horarios)
      values ('20000000-0000-0000-0000-000000000001', 'Losartana', '1 comp', array['08:00'::time]);
    raise exception 'Bia cadastrou prescrição';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.doses_do_dia(current_date);
    raise exception 'Bia viu as doses';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 2. Supervisora cadastra receita e prescrições (nascem aguardando).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
insert into public.receitas (id, residente_id, medico, crm) values
  ('60000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Dr. Silva', '12345');
insert into public.prescricoes (id, receita_id, residente_id, medicamento, dose, horarios, inicio, controle) values
  ('61000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   'Losartana 50 mg', '1 comprimido', array['08:00'::time, '20:00'::time], '2026-12-01', 'nenhum'),
  ('61000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   'Clonazepam 2 mg', '1 comprimido', array['21:00'::time], '2026-12-01', 'azul');
insert into public.prescricoes (id, receita_id, residente_id, medicamento, dose, se_necessario, indicacao, inicio) values
  ('61000000-0000-0000-0000-000000000003', '60000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   'Dipirona 500 mg', '1 comprimido', true, 'Dor ou febre', '2026-12-01');
do $$
begin
  begin
    insert into public.prescricoes (residente_id, medicamento, dose, horarios, status, criado_por)
      values ('20000000-0000-0000-0000-000000000001', 'X', '1', array['08:00'::time], 'ativa', '00000000-0000-0000-0000-00000000000b');
    raise exception 'prescrição nasceu ativa';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.aprovar_prescricao('61000000-0000-0000-0000-000000000001');
    raise exception 'supervisora aprovou (só a enfermeira aprova)';
  exception when insufficient_privilege then null;
  end;
  -- Aguardando aprovação: não aparece na medicação do dia.
  if exists (select 1 from public.doses_do_dia('2026-12-09')) then raise exception 'dose sem aprovação apareceu'; end if;
end $$;

-- 3. Enfermeira aprova duas e recusa nada; conteúdo não pode ser alterado.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select public.aprovar_prescricao('61000000-0000-0000-0000-000000000001');
select public.aprovar_prescricao('61000000-0000-0000-0000-000000000002');
select public.aprovar_prescricao('61000000-0000-0000-0000-000000000003');
reset role;
do $$
begin
  begin
    update public.prescricoes set dose = '2 comprimidos' where id = '61000000-0000-0000-0000-000000000001';
    raise exception 'dose alterada depois de criada';
  exception when insufficient_privilege then null;
  end;
end $$;
set role authenticated;

-- 4. Doses do dia: 08:00, 20:00 (losartana) e 21:00 (clonazepam) no horário de São Paulo.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
do $$
declare n int;
begin
  select count(*) into n from public.doses_do_dia('2026-12-09');
  if n <> 3 then raise exception 'esperava 3 doses, veio %', n; end if;
  if not exists (select 1 from public.doses_do_dia('2026-12-09') where previsto_em = '2026-12-09 11:00:00+00') then
    raise exception 'horário com fuso errado';
  end if;
end $$;

-- 5. Cuidadora registra; reenvio não duplica; outra pessoa não registra o mesmo horário.
do $$
declare a uuid; b uuid;
begin
  a := public.registrar_dose('70000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000001',
                             '2026-12-09 11:00:00+00', 'dado', null, null, '2026-12-09 11:05:00+00');
  b := public.registrar_dose('70000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000001',
                             '2026-12-09 11:00:00+00', 'dado', null, null, '2026-12-09 11:05:00+00');
  if a <> b then raise exception 'reenvio duplicou'; end if;
  begin
    perform public.registrar_dose('70000000-0000-0000-0000-000000000002', '61000000-0000-0000-0000-000000000001',
                                  '2026-12-09 11:00:00+00', 'dado', null, null, null);
    raise exception 'dose registrada duas vezes';
  exception when raise_exception then
    if sqlerrm not like '%já foi registrada%' then raise; end if;
  end;
  begin
    perform public.registrar_dose('70000000-0000-0000-0000-000000000003', '61000000-0000-0000-0000-000000000001',
                                  '2026-12-09 12:00:00+00', 'dado', null, null, null);
    raise exception 'aceitou horário fora da prescrição';
  exception when raise_exception then
    if sqlerrm not like '%fora da prescrição%' then raise; end if;
  end;
  begin
    perform public.registrar_dose('70000000-0000-0000-0000-000000000004', '61000000-0000-0000-0000-000000000002',
                                  '2026-12-10 00:00:00+00', 'recusado', '', null, null);
    raise exception 'recusa sem motivo aceita';
  exception when raise_exception then
    if sqlerrm not like '%motivo%' then raise; end if;
  end;
  perform public.registrar_dose('70000000-0000-0000-0000-000000000005', '61000000-0000-0000-0000-000000000002',
                                '2026-12-10 00:00:00+00', 'recusado', 'Cuspiu o comprimido', null, null);
  -- "Se necessário": precisa de motivo.
  begin
    perform public.registrar_dose('70000000-0000-0000-0000-000000000006', '61000000-0000-0000-0000-000000000003',
                                  null, 'dado', null, null, null);
    raise exception 'SN sem motivo aceita';
  exception when raise_exception then
    if sqlerrm not like '%motivo%' then raise; end if;
  end;
  perform public.registrar_dose('70000000-0000-0000-0000-000000000007', '61000000-0000-0000-0000-000000000003',
                                null, 'dado', 'Febre 38,2', null, null);
  if (select count(*) from public.doses_do_dia('2026-12-09') where administracao_id is not null) <> 2 then
    raise exception 'doses registradas não aparecem no dia';
  end if;
end $$;

-- 6. Registro não pode ser alterado; Bia (sem permissão) não registra.
reset role;
do $$
begin
  begin
    update public.administracoes set resultado = 'nao_dado';
    raise exception 'dose alterada';
  exception when insufficient_privilege then null;
  end;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
do $$
begin
  begin
    perform public.registrar_dose(gen_random_uuid(), '61000000-0000-0000-0000-000000000001',
                                  '2026-12-10 11:00:00+00', 'dado', null, null, null);
    raise exception 'Bia registrou dose';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 7. Suspensão: horários seguintes somem, o que já foi registrado continua.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
reset role;
update public.prescricoes set encerrado_em = '2026-12-09 12:00:00+00', status = 'suspensa',
  encerrado_por = '00000000-0000-0000-0000-00000000000b', motivo_encerramento = 'Médico trocou'
  where id = '61000000-0000-0000-0000-000000000001';
set role authenticated;
do $$
begin
  if (select count(*) from public.doses_do_dia('2026-12-09') where prescricao_id = '61000000-0000-0000-0000-000000000001') <> 1 then
    raise exception 'suspensa: deveria sobrar só a dose das 08:00 já registrada';
  end if;
  begin
    perform public.suspender_prescricao('61000000-0000-0000-0000-000000000001', 'de novo');
    raise exception 'suspendeu duas vezes';
  exception when raise_exception then null;
  end;
end $$;

-- 8. Conferência com o papel: divergência precisa ser descrita.
do $$
begin
  insert into public.conferencias_papel (dia, turno, confere) values ('2026-12-09', 'diurno', true);
  begin
    insert into public.conferencias_papel (dia, turno, confere) values ('2026-12-09', 'noturno', false);
    raise exception 'divergência sem descrição';
  exception when check_violation then null;
  end;
end $$;
reset role;

\echo 'test_fase2a_medicacao: todos os testes passaram'
