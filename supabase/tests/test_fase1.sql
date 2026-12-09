-- Testes da fase 1. Cada bloco falha com exceção se a regra for quebrada.
\set QUIET on
\o /dev/null

-- Dados base (como postgres) ----------------------------------------------
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'), -- admin
  ('00000000-0000-0000-0000-00000000000b'), -- supervisor
  ('00000000-0000-0000-0000-00000000000c'), -- cuidadora da higiene, diurno
  ('00000000-0000-0000-0000-00000000000d'), -- limpeza, diurno
  ('00000000-0000-0000-0000-00000000000e'); -- higiene, inativa

insert into public.areas (id, nome) values
  ('10000000-0000-0000-0000-000000000001', 'Higiene'),
  ('10000000-0000-0000-0000-000000000002', 'Limpeza');

insert into public.perfis (id, nome, usuario, papel, area_id, turno, ativo) values
  ('00000000-0000-0000-0000-00000000000a', 'Alysson', 'alysson', 'admin', null, null, true),
  ('00000000-0000-0000-0000-00000000000b', 'Sup', 'supervisora', 'supervisor', null, null, true),
  ('00000000-0000-0000-0000-00000000000c', 'Ana', 'ana', 'colaborador', '10000000-0000-0000-0000-000000000001', 'diurno', true),
  ('00000000-0000-0000-0000-00000000000d', 'Bia', 'bia', 'colaborador', '10000000-0000-0000-0000-000000000002', 'diurno', true),
  ('00000000-0000-0000-0000-00000000000e', 'Ex', 'excolab', 'colaborador', '10000000-0000-0000-0000-000000000001', 'diurno', false);

insert into public.residentes (id, nome, quarto, grau_dependencia) values
  ('20000000-0000-0000-0000-000000000001', 'Dona Maria', '4', 3);

insert into public.modelos_tarefa (id, titulo, area_id, turno, residente_id, recorrencia, dias_semana, data_unica, horarios, exige_foto) values
  ('30000000-0000-0000-0000-000000000001', 'Banho da Dona Maria', '10000000-0000-0000-0000-000000000001', 'diurno',
   '20000000-0000-0000-0000-000000000001', 'diaria', '{}', null, array['08:00'::time], 'uma'),
  ('30000000-0000-0000-0000-000000000002', 'Limpar quarto 4', '10000000-0000-0000-0000-000000000002', null,
   null, 'semanal', '{3}', null, array['10:00'::time, '15:00'::time], 'antes_depois'), -- quartas
  ('30000000-0000-0000-0000-000000000003', 'Dedetização', '10000000-0000-0000-0000-000000000002', null,
   null, 'unica', '{}', '2026-12-10', array['09:00'::time], 'nenhuma');

-- 1. Geração: quarta 09/12/2026 => banho (1) + limpeza (2 horários) = 3; dedetização só dia 10.
do $$
declare n int;
begin
  n := public.gerar_tarefas('2026-12-09');
  if n <> 3 then raise exception 'esperava 3 tarefas, gerou %', n; end if;
  n := public.gerar_tarefas('2026-12-09');
  if n <> 0 then raise exception 'geração repetida criou % tarefas', n; end if;
  n := public.gerar_tarefas('2026-12-10');
  if n <> 2 then raise exception 'quinta: esperava banho + dedetização, gerou %', n; end if;
  -- 08:00 em São Paulo = 11:00 UTC
  if not exists (select 1 from public.tarefas where titulo = 'Banho da Dona Maria'
                 and prazo = '2026-12-09 11:00:00+00') then
    raise exception 'prazo com fuso errado';
  end if;
end $$;

-- 2. Visibilidade: Ana (higiene) vê só o banho; Bia (limpeza) vê limpeza e dedetização.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$
begin
  if (select count(*) from public.tarefas) <> 2 then
    raise exception 'Ana deveria ver 2 banhos, vê %', (select count(*) from public.tarefas);
  end if;
  if exists (select 1 from public.tarefas where titulo <> 'Banho da Dona Maria') then
    raise exception 'Ana vê tarefa de outra área';
  end if;
  if exists (select 1 from public.modelos_tarefa) then
    raise exception 'colaborador não deveria ver modelos';
  end if;
  if (select count(*) from public.perfis) <> 1 then
    raise exception 'colaborador deveria ver só o próprio perfil';
  end if;
end $$;

-- 3. Concluir sem foto falha; com foto funciona; reenvio é idempotente.
do $$
declare
  t uuid := (select id from public.tarefas where prazo = '2026-12-09 11:00:00+00');
  e1 uuid; e2 uuid;
begin
  begin
    perform public.registrar_execucao(gen_random_uuid(), t, 'realizada', null, '[]', now());
    raise exception 'aceitou sem foto';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '%exige uma foto%' then raise; end if;
  end;

  begin
    perform public.registrar_execucao(gen_random_uuid(), t, 'realizada', null,
      jsonb_build_array(jsonb_build_object('caminho', gen_random_uuid()::text || '/x.jpg')), now());
    raise exception 'aceitou foto de outra tarefa';
  exception when sqlstate 'P0001' then null;
  end;

  e1 := public.registrar_execucao('40000000-0000-0000-0000-000000000001', t, 'realizada', 'ok',
    jsonb_build_array(jsonb_build_object('caminho', t::text || '/a.jpg')), now() + interval '2 days');
  e2 := public.registrar_execucao('40000000-0000-0000-0000-000000000001', t, 'realizada', 'ok',
    jsonb_build_array(jsonb_build_object('caminho', t::text || '/a.jpg')), now());
  if e1 <> e2 then raise exception 'reenvio criou outra execução'; end if;

  if (select status from public.tarefas where id = t) <> 'realizada' then
    raise exception 'status não virou realizada';
  end if;
  if (select executado_em from public.execucoes where id = e1) > now() + interval '5 minutes' then
    raise exception 'aceitou data no futuro';
  end if;

  begin
    perform public.registrar_execucao(gen_random_uuid(), t, 'realizada', null,
      jsonb_build_array(jsonb_build_object('caminho', t::text || '/b.jpg')), now());
    raise exception 'registrou duas vezes';
  exception when sqlstate 'P0001' then null;
  end;
end $$;

-- 4. Registros não podem ser alterados nem apagados.
do $$
begin
  begin
    update public.execucoes set observacao = 'mudou';
    if found then raise exception 'conseguiu editar execução'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.evidencias;
    if found then raise exception 'conseguiu apagar evidência'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    update public.tarefas set status = 'aprovada';
    if found then raise exception 'colaborador mudou status diretamente'; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

-- 5. Colaborador não confere nem gera tarefas; não registra tarefa de outra área.
do $$
declare t uuid;
begin
  begin
    perform public.conferir_tarefa((select id from public.tarefas limit 1), 'aprovada', null);
    raise exception 'colaborador conferiu';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.gerar_tarefas('2026-12-11');
    raise exception 'colaborador gerou tarefas';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('teste.limpeza', (select id::text from public.tarefas
  where titulo = 'Limpar quarto 4' order by prazo limit 1), false);
set role authenticated;
do $$
begin
  perform public.registrar_execucao(gen_random_uuid(), current_setting('teste.limpeza')::uuid,
    'nao_realizada', 'x', '[]', now());
  raise exception 'registrou tarefa de outra área';
exception when insufficient_privilege then null;
end $$;

-- 6. Não realizada exige motivo (Bia, limpeza).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
do $$
declare t uuid := (select id from public.tarefas where titulo = 'Limpar quarto 4' order by prazo limit 1);
begin
  begin
    perform public.registrar_execucao(gen_random_uuid(), t, 'nao_realizada', '  ', '[]', now());
    raise exception 'aceitou sem motivo';
  exception when sqlstate 'P0001' then null;
  end;
  perform public.registrar_execucao(gen_random_uuid(), t, 'nao_realizada', 'Residente dormindo', '[]', now());
end $$;

-- 7. Supervisor devolve (exige comentário) e colaboradora refaz; depois aprova.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$
declare t uuid := (select id from public.tarefas where prazo = '2026-12-09 11:00:00+00');
begin
  if (select count(*) from public.tarefas) <> 5 then
    raise exception 'supervisor deveria ver todas as 5 tarefas';
  end if;
  begin
    perform public.conferir_tarefa(t, 'devolvida', '');
    raise exception 'devolveu sem comentário';
  exception when sqlstate 'P0001' then null;
  end;
  perform public.conferir_tarefa(t, 'devolvida', 'Foto escura, refazer');
  if (select status from public.tarefas where id = t) <> 'devolvida' then
    raise exception 'status não virou devolvida';
  end if;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$
declare t uuid := (select id from public.tarefas where prazo = '2026-12-09 11:00:00+00');
begin
  perform public.registrar_execucao(gen_random_uuid(), t, 'realizada', null,
    jsonb_build_array(jsonb_build_object('caminho', t::text || '/c.jpg')), now());
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$
declare t uuid := (select id from public.tarefas where prazo = '2026-12-09 11:00:00+00');
begin
  perform public.conferir_tarefa(t, 'aprovada', null);
  if (select status from public.tarefas where id = t) <> 'aprovada' then
    raise exception 'status não virou aprovada';
  end if;
  if (select count(*) from public.execucoes where tarefa_id = t) <> 2 then
    raise exception 'histórico deveria ter 2 execuções';
  end if;
end $$;

-- 8. Perfil inativo não vê nada.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
do $$
begin
  if exists (select 1 from public.tarefas) or exists (select 1 from public.residentes) then
    raise exception 'perfil inativo ainda vê dados';
  end if;
end $$;

-- 9. Fotos: só envia para pasta de tarefa visível.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$
declare t uuid := (select id from public.tarefas where prazo = '2026-12-09 11:00:00+00');
begin
  insert into storage.objects (bucket_id, name) values ('evidencias', t::text || '/ok.jpg');
  begin
    insert into storage.objects (bucket_id, name) values ('evidencias', 'qualquer/coisa.jpg');
    raise exception 'enviou foto para pasta inválida';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 10. Anônimo não executa funções.
set role anon;
do $$
begin
  perform public.gerar_tarefas('2026-12-12');
  raise exception 'anônimo gerou tarefas';
exception when insufficient_privilege then null;
end $$;
reset role;

\echo 'test_fase1: todos os testes passaram'
