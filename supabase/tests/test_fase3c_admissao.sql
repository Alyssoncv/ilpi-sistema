-- Ficha de admissão, familiares e avaliação de dependência.
\set QUIET on
\o /dev/null
set role authenticated;

-- 1. Cuidadora que dá medicação vê o prontuário, mas não a ficha (renda, curatela).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
do $$
begin
  begin
    insert into public.residentes_ficha (residente_id, documento) values ('20000000-0000-0000-0000-000000000001', 'RG 1');
    raise exception 'cuidadora gravou ficha';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.avaliacoes_dependencia (residente_id, grau) values ('20000000-0000-0000-0000-000000000001', 3);
    raise exception 'cuidadora registrou avaliação';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 2. Enfermeira grava ficha e familiar; carimbo de quem atualizou.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
insert into public.residentes_ficha (residente_id, documento, estado_civil, renda, manutencao_paga_por, valor_manutencao, anamnese)
  values ('20000000-0000-0000-0000-000000000001', 'RG 123', 'viuvo', '{aposentadoria}', '{familia}', 3500, '{"quedas": {"r": "sim", "d": "2 em 2025"}}');
insert into public.residentes_familiares (residente_id, ordem, nome, parentesco, telefone)
  values ('20000000-0000-0000-0000-000000000001', 1, 'Maria', 'Filha', '62 99999-0000');
update public.residentes_ficha set profissao = 'Professora' where residente_id = '20000000-0000-0000-0000-000000000001';
do $$
begin
  if (select atualizado_por from public.residentes_ficha) <> '00000000-0000-0000-0000-0000000000f1' then
    raise exception 'sem carimbo';
  end if;
  if (select count(*) from public.residentes_familiares) <> 1 then raise exception 'familiar não gravou'; end if;
end $$;

-- 3. Avaliação de dependência atualiza o grau do residente; a mais recente vale.
insert into public.avaliacoes_dependencia (residente_id, avaliado_em, grau, grau_sugerido, respostas)
  values ('20000000-0000-0000-0000-000000000001', '2026-12-01', 3, 3, '{"banho": "auxilio"}');
insert into public.avaliacoes_dependencia (residente_id, avaliado_em, grau, grau_sugerido)
  values ('20000000-0000-0000-0000-000000000001', '2026-06-01', 1, 1);
do $$
begin
  if (select grau_dependencia from public.residentes where id = '20000000-0000-0000-0000-000000000001') <> 3 then
    raise exception 'grau não seguiu a avaliação mais recente';
  end if;
  begin
    update public.avaliacoes_dependencia set grau = 2;
    raise exception 'avaliação alterada';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.avaliacoes_dependencia (residente_id, grau, registrado_por)
      values ('20000000-0000-0000-0000-000000000001', 2, '00000000-0000-0000-0000-00000000000a');
    raise exception 'avaliação em nome de outra pessoa';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 3b. Morse: risco precisa bater com os pontos.
insert into public.avaliacoes_morse (residente_id, motivo, pontos, risco, respostas)
  values ('20000000-0000-0000-0000-000000000001', 'admissao', 55, 'alto', '{"historico": 25, "marcha": 20}');
do $$
begin
  begin
    insert into public.avaliacoes_morse (residente_id, pontos, risco) values ('20000000-0000-0000-0000-000000000001', 55, 'baixo');
    raise exception 'aceitou risco errado';
  exception when check_violation then null;
  end;
end $$;

-- 3c. Braden: risco precisa bater com os pontos (menor = mais risco).
insert into public.avaliacoes_braden (residente_id, motivo, pontos, risco) values ('20000000-0000-0000-0000-000000000001', 'admissao', 12, 'alto');
do $$
begin
  begin
    insert into public.avaliacoes_braden (residente_id, pontos, risco) values ('20000000-0000-0000-0000-000000000001', 20, 'alto');
    raise exception 'Braden aceitou risco errado';
  exception when check_violation then null;
  end;
end $$;

-- 3d. Revisão do PIA: próxima precisa ser depois.
insert into public.pia_revisoes (residente_id, revisado_em, motivo, proxima_revisao) values ('20000000-0000-0000-0000-000000000001', '2026-12-10', 'admissao', '2027-03-10');
do $$
begin
  begin
    insert into public.pia_revisoes (residente_id, revisado_em, proxima_revisao) values ('20000000-0000-0000-0000-000000000001', '2026-12-10', '2026-12-01');
    raise exception 'aceitou próxima revisão no passado';
  exception when check_violation then null;
  end;
end $$;

-- 4. Cuidadora lê a avaliação (prontuário), mas não a ficha.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
do $$
begin
  if (select count(*) from public.avaliacoes_dependencia) <> 2 then raise exception 'cuidadora não vê avaliação'; end if;
  if (select count(*) from public.avaliacoes_morse) <> 1 then raise exception 'cuidadora não vê Morse'; end if;
  if (select count(*) from public.avaliacoes_braden) <> 1 then raise exception 'cuidadora não vê Braden'; end if;
  begin
    insert into public.avaliacoes_morse (residente_id, pontos, risco) values ('20000000-0000-0000-0000-000000000001', 0, 'baixo');
    raise exception 'cuidadora registrou Morse';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public.residentes_ficha) or exists (select 1 from public.residentes_familiares) or exists (select 1 from public.pia_revisoes) then
    raise exception 'cuidadora viu a ficha';
  end if;
end $$;

-- 5. Colaborador sem prontuário não vê nada.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
do $$
begin
  if exists (select 1 from public.avaliacoes_dependencia) then raise exception 'colaborador viu avaliação'; end if;
end $$;

reset role;
\echo 'test_fase3c_admissao: todos os testes passaram'
