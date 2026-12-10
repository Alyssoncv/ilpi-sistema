-- Nutricionista no prontuário: MAN, registros, receituário com suplemento e pedido de exames.
\set QUIET on
\o /dev/null

update public.perfis set registro_profissional = 'CRN-3 12345' where id = '00000000-0000-0000-0000-0000000000a1';
set role authenticated;

-- 1. Bia (sem permissão) não registra nem vê.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
do $$
begin
  begin
    insert into public.avaliacoes_man (residente_id, pontos_triagem, classificacao)
      values ('20000000-0000-0000-0000-000000000001', 10, 'risco');
    raise exception 'Bia registrou MAN';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.emitir_documento_nutricao('20000000-0000-0000-0000-000000000001', 'pedido_exame', 'Albumina', null);
    raise exception 'Bia emitiu pedido';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 2. Nutricionista registra MAN, estado e observação; passa a ver o prontuário.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
insert into public.avaliacoes_man (residente_id, peso_kg, altura_m, imc, pontos_triagem, pontos_total, classificacao, respostas)
  values ('20000000-0000-0000-0000-000000000001', 48.5, 1.58, 19.4, 9, 18.5, 'risco', '{"a": 1}');
insert into public.nutricao_registros (residente_id, tipo, texto)
  values ('20000000-0000-0000-0000-000000000001', 'estado', 'Emagrecida, aceita bem a dieta pastosa');
do $$
begin
  if not public.pode_ver_prontuario() then raise exception 'nutricionista sem prontuário'; end if;
  if (select count(*) from public.avaliacoes_man) <> 1 then raise exception 'MAN não gravou'; end if;
  begin
    update public.avaliacoes_man set classificacao = 'normal';
    raise exception 'MAN alterada';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.avaliacoes_man (residente_id, pontos_triagem, classificacao)
      values ('20000000-0000-0000-0000-000000000001', 20, 'normal');
    raise exception 'aceitou triagem acima de 14';
  exception when check_violation then null;
  end;
end $$;

-- 3. Receituário com suplemento: vira prescrição aguardando a enfermeira.
do $$
declare v_doc uuid; v_p public.prescricoes;
begin
  v_doc := public.emitir_documento_nutricao('20000000-0000-0000-0000-000000000001', 'receituario',
    'Fracionar as refeições', '[{"medicamento": "Suplemento hipercalórico", "apresentacao": "pó 400 g", "dose": "1 medida (30 g) em 200 ml de leite", "horarios": ["15:00", "10:00"], "fim": "", "instrucoes": "Servir no lanche"}]');
  select p.* into v_p from public.prescricoes p join public.nutricao_documentos d on d.receita_id = p.receita_id where d.id = v_doc;
  if v_p.status <> 'aguardando' or v_p.horarios <> array['10:00'::time, '15:00'::time] then
    raise exception 'suplemento não virou prescrição aguardando: % %', v_p.status, v_p.horarios;
  end if;
  if (select crm from public.receitas where id = v_p.receita_id) <> 'CRN-3 12345' then raise exception 'sem CRN'; end if;
  begin
    update public.nutricao_documentos set texto = 'outro' where id = v_doc;
    raise exception 'documento alterado';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.emitir_documento_nutricao('20000000-0000-0000-0000-000000000001', 'receituario', '', '[]');
    raise exception 'aceitou receituário vazio';
  exception when raise_exception then
    if sqlerrm like '%aceitou%' then raise; end if;
  end;
end $$;
select public.emitir_documento_nutricao('20000000-0000-0000-0000-000000000001', 'pedido_exame', E'Albumina\nHemograma', null);

-- 4. A enfermeira vê e aprova o suplemento; a supervisora marca o exame.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
do $$
begin
  if (select count(*) from public.nutricao_documentos) <> 2 then raise exception 'enfermeira não vê os documentos'; end if;
  perform public.aprovar_prescricao((select id from public.prescricoes where medicamento = 'Suplemento hipercalórico'));
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$
declare v_c uuid;
begin
  insert into public.consultas (residente_id, tipo, descricao, data_hora)
    values ('20000000-0000-0000-0000-000000000001', 'exame', 'Albumina, Hemograma', now() + interval '3 days') returning id into v_c;
  perform public.resolver_pedido_exame((select id from public.nutricao_documentos where tipo = 'pedido_exame'), v_c, null);
  if (select consulta_id from public.nutricao_documentos where tipo = 'pedido_exame') <> v_c then raise exception 'pedido não ligado'; end if;
end $$;
reset role;
do $$
begin
  if (select status from public.prescricoes where medicamento = 'Suplemento hipercalórico') <> 'ativa' then
    raise exception 'suplemento não ativou';
  end if;
end $$;

-- 5. Alerta de MAN vencida: Dona Maria acabou de ser avaliada; um residente novo nunca foi.
insert into public.residentes (id, nome) values ('20000000-0000-0000-0000-0000000000b2', 'Seu João');
do $$
begin
  if (select count(*) from public.man_vencidas()) <> 1 then raise exception 'esperava 1 MAN vencida'; end if;
  perform public.marcar_aviso_man((now() at time zone 'America/Sao_Paulo')::date);
  if exists (select 1 from public.aviso_man_pendente()) then raise exception 'aviso de MAN repetido no dia'; end if;
end $$;
update public.residentes set ativo = false where id = '20000000-0000-0000-0000-0000000000b2';

\echo 'test_fase3b_nutricao: todos os testes passaram'
