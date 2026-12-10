-- Sinais vitais, faixas por residente, intercorrências, alertas e passagem de plantão.
\set QUIET on
\o /dev/null

set role authenticated;

-- 1. Bia (sem acesso ao prontuário) registra sinais; vê só o que ela registrou.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
insert into public.sinais_vitais (client_id, residente_id, fc, spo2) values
  ('80000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 80, 89);
do $$
begin
  if (select fora_faixa from public.sinais_vitais where client_id = '80000000-0000-0000-0000-000000000001') <> array['spo2'] then
    raise exception 'saturação 89 deveria estar fora da faixa padrão';
  end if;
  -- Reenvio do mesmo registro (sem internet) não duplica.
  begin
    insert into public.sinais_vitais (client_id, residente_id, fc) values
      ('80000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 80);
    raise exception 'duplicou';
  exception when unique_violation then null;
  end;
  begin
    insert into public.faixas_sinais (residente_id, tipo, minimo, maximo)
      values ('20000000-0000-0000-0000-000000000001', 'spo2', 88, 100);
    raise exception 'Bia ajustou faixa';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.sinais_vitais (client_id, residente_id, fc, registrado_por) values
      (gen_random_uuid(), '20000000-0000-0000-0000-000000000001', 70, '00000000-0000-0000-0000-00000000000c');
    raise exception 'registrou em nome de outra pessoa';
  exception when insufficient_privilege then null;
  end;
end $$;
insert into public.registros_prontuario (client_id, residente_id, tipo, categoria, texto) values
  ('81000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'intercorrencia', 'queda', 'Caiu no banheiro, sem ferimento');

-- Ana não vê o registro da Bia.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$
begin
  if exists (select 1 from public.sinais_vitais) or exists (select 1 from public.registros_prontuario) then
    raise exception 'Ana viu registro de saúde de outra pessoa';
  end if;
end $$;

-- 2. Enfermeira ajusta a faixa do residente (DPOC: saturação até 88 é aceitável).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
insert into public.faixas_sinais (residente_id, tipo, minimo, maximo)
  values ('20000000-0000-0000-0000-000000000001', 'spo2', 88, 100);
insert into public.sinais_vitais (client_id, residente_id, spo2, temperatura) values
  ('80000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 89, 38.1);
do $$
begin
  if (select fora_faixa from public.sinais_vitais where client_id = '80000000-0000-0000-0000-000000000002') <> array['temperatura'] then
    raise exception 'faixa do residente não foi usada';
  end if;
  if (select count(*) from public.sinais_vitais) <> 2 then raise exception 'enfermeira deveria ver tudo'; end if;
  begin
    perform * from public.alertas_saude_pendentes();
    raise exception 'usuário chamou alertas de saúde';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 3. Registros não mudam; só a marca de alerta.
do $$
begin
  begin
    update public.registros_prontuario set texto = 'outro';
    raise exception 'registro alterado';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.sinais_vitais;
    raise exception 'sinal apagado';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4. Alertas: vão para supervisora e enfermeira (não para quem registrou).
set role service_role;
do $$
declare n int;
begin
  -- 2 eventos da Bia (sinal + queda) x 2 destinatários + 1 sinal da enfermeira x 1 (a supervisora) = 5
  select count(*) into n from public.alertas_saude_pendentes();
  if n <> 5 then raise exception 'esperava 5 alertas, veio %', n; end if;
  if exists (select 1 from public.alertas_saude_pendentes() a join public.perfis p on p.id = a.perfil_id where p.papel = 'colaborador' and not p.aprova_receitas) then
    raise exception 'alerta para quem não deveria';
  end if;
  perform public.marcar_alertas_saude(array(select id from public.sinais_vitais), array(select id from public.registros_prontuario));
  if exists (select 1 from public.alertas_saude_pendentes()) then raise exception 'alerta repetido'; end if;
end $$;
reset role;

-- 5. Passagem de plantão.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
insert into public.passagem_notas (dia, turno, texto) values ('2026-12-09', 'diurno', 'Dona Maria comeu pouco no almoço');
insert into public.passagem_leituras (dia, turno) values ('2026-12-09', 'diurno');
do $$
begin
  begin
    insert into public.passagem_leituras (dia, turno) values ('2026-12-09', 'diurno');
    raise exception 'leitura duplicada';
  exception when unique_violation then null;
  end;
end $$;
reset role;

\echo 'test_fase2b_prontuario: todos os testes passaram'
