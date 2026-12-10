-- Registros do dia, atividades e avisos.
\set QUIET on
\o /dev/null
set role authenticated;

-- 1. Cuidadora (sem permissões especiais) registra cuidados; não define meta nem atividade.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
insert into public.registros_alimentacao (client_id, residente_id, dia, refeicao, aceitacao)
  values (gen_random_uuid(), '20000000-0000-0000-0000-000000000001', (now() at time zone 'America/Sao_Paulo')::date, 'almoco', 25);
insert into public.registros_hidratacao (client_id, residente_id, momento, ml)
  values (gen_random_uuid(), '20000000-0000-0000-0000-000000000001', now(), 200);
insert into public.registros_higiene (client_id, residente_id, momento, tipo, higiene_oral, pele_alterada, pele_obs)
  values (gen_random_uuid(), '20000000-0000-0000-0000-000000000001', now() + interval '2 hours', 'aspersao', true, true, 'Vermelhidão no sacro');
do $$
begin
  if (select momento from public.registros_higiene) > now() + interval '6 minutes' then raise exception 'aceitou hora no futuro'; end if;
  begin
    insert into public.registros_alimentacao (client_id, residente_id, dia, refeicao, aceitacao)
      values (gen_random_uuid(), '20000000-0000-0000-0000-000000000001', current_date, 'jantar', 30);
    raise exception 'aceitou 30%%';
  exception when check_violation then null;
  end;
  begin
    insert into public.registros_decubito (client_id, residente_id, momento, posicao, pele_alterada)
      values (gen_random_uuid(), '20000000-0000-0000-0000-000000000001', now(), 'DD', true);
    raise exception 'pele alterada sem descrição';
  exception when check_violation then null;
  end;
  begin
    insert into public.metas_cuidado (residente_id, meta_agua_ml) values ('20000000-0000-0000-0000-000000000001', 2000);
    raise exception 'cuidadora definiu meta';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.atividades (titulo, tipo, realizada_em) values ('Bingo', 'cognitiva', now());
    raise exception 'cuidadora lançou atividade';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.registros_hidratacao set ml = 500;
    if found then raise exception 'hidratação alterada'; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

-- 2. Pele alterada virou intercorrência no prontuário.
reset role;
do $$
begin
  if not exists (select 1 from public.registros_prontuario where categoria = 'Lesão de pele' and texto like 'Observado no banho: Vermelhidão%') then
    raise exception 'pele não virou intercorrência';
  end if;
end $$;
set role authenticated;

-- 3. Enfermeira define meta e lança atividade com participação.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
insert into public.metas_cuidado (residente_id, meta_agua_ml, decubito_horas) values ('20000000-0000-0000-0000-000000000001', 1800, 2);
do $$
declare v uuid;
begin
  if public.meta_agua('20000000-0000-0000-0000-000000000001') <> 1800 then raise exception 'meta não gravou'; end if;
  insert into public.atividades (titulo, tipo, realizada_em) values ('Bingo', 'cognitiva', now()) returning id into v;
  insert into public.atividade_participacoes (atividade_id, residente_id, participou, engajamento)
    values (v, '20000000-0000-0000-0000-000000000001', true, 'alto');
  begin
    insert into public.atividade_participacoes (atividade_id, residente_id, participou, engajamento)
      values (v, '20000000-0000-0000-0000-0000000000b2', false, 'alto');
    raise exception 'engajamento de quem não participou';
  exception when check_violation or foreign_key_violation then null;
  end;
end $$;

-- 4. Avisos: aceitação baixa vai para a nutricionista uma vez só.
reset role;
do $$
declare v_chaves text[];
begin
  select array_agg(chave) into v_chaves from public.alertas_cuidados_pendentes() a
    join public.perfis p on p.id = a.perfil_id where a.chave like 'alim-%' and p.nutricionista;
  if coalesce(array_length(v_chaves, 1), 0) <> 1 then raise exception 'aviso de aceitação: %', v_chaves; end if;
  perform public.marcar_alertas_cuidados(v_chaves);
  if exists (select 1 from public.alertas_cuidados_pendentes() where chave like 'alim-%') then raise exception 'aviso repetido'; end if;
end $$;

\echo 'test_fase3d_cuidados: todos os testes passaram'
