-- Cardápio semanal e tarefas da cozinha.
\set QUIET on
\o /dev/null

insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.areas (id, nome) values ('10000000-0000-0000-0000-0000000000c0', 'Cozinha');
insert into public.perfis (id, nome, usuario, papel, nutricionista) values
  ('00000000-0000-0000-0000-0000000000a1', 'Nutri', 'nutricionista', 'colaborador', true);
-- Semana que vem (segunda-feira), para as tarefas ficarem no futuro.
create table public._t_semana as select date_trunc('week', now() + interval '7 days')::date as segunda;
grant select on public._t_semana to authenticated;

set role authenticated;

-- 1. Bia (sem permissão) não cria cardápio.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
do $$
begin
  begin
    insert into public.cardapios (semana) select segunda from public._t_semana;
    raise exception 'Bia criou cardápio';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 2. Nutricionista lança o rascunho e marca a Dona Maria.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
insert into public.cardapios (id, semana) select '90000000-0000-0000-0000-000000000001'::uuid, segunda from public._t_semana;
insert into public.cardapio_itens (cardapio_id, dia, refeicao, prato, pastosa)
select '90000000-0000-0000-0000-000000000001'::uuid, segunda, 'cafe'::public.refeicao, 'Pão com ovo, leite com achocolatado', 'Mingau de maisena' from public._t_semana
union all
select '90000000-0000-0000-0000-000000000001'::uuid, segunda, 'almoco'::public.refeicao, 'Arroz, feijão, frango assado', '' from public._t_semana
union all
select '90000000-0000-0000-0000-000000000001'::uuid, segunda + 1, 'almoco'::public.refeicao, 'Galinhada, feijão', '' from public._t_semana;
insert into public.cardapio_vespera (cardapio_id, dia, horario, texto)
select '90000000-0000-0000-0000-000000000001'::uuid, segunda - 1, '14:00', 'Descongelar frango para amanhã' from public._t_semana;
select public.marcar_dieta('20000000-0000-0000-0000-000000000001', true, true);
do $$
begin
  begin
    insert into public.cardapio_itens (cardapio_id, dia, refeicao, prato)
    select '90000000-0000-0000-0000-000000000001'::uuid, segunda + 9, 'ceia', 'Fora da semana' from public._t_semana;
    raise exception 'aceitou dia fora da semana';
  exception when raise_exception then
    if sqlerrm like '%aceitou%' then raise; end if;
  end;
  -- Publicar direto pela tabela não pode (só pela função, que gera as tarefas).
  begin
    update public.cardapios set status = 'publicado' where id = '90000000-0000-0000-0000-000000000001';
    raise exception 'publicou sem a função';
  exception when insufficient_privilege then null;
  end;
  -- Sem área da cozinha configurada, não publica.
  begin
    perform public.publicar_cardapio('90000000-0000-0000-0000-000000000001');
    raise exception 'publicou sem área da cozinha';
  exception when raise_exception then
    if sqlerrm not like '%área da cozinha%' then raise; end if;
  end;
end $$;

-- Bia não vê o rascunho.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
do $$
begin
  if exists (select 1 from public.cardapios) then raise exception 'Bia viu rascunho'; end if;
  begin
    perform public.marcar_dieta('20000000-0000-0000-0000-000000000001', false, false);
    raise exception 'Bia marcou dieta';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 3. Administrador escolhe as áreas; a nutricionista não mexe na configuração.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
update public.config_cozinha set area_ajuda_id = '10000000-0000-0000-0000-000000000002';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$
begin
  if (select area_ajuda_id from public.config_cozinha) is not null then raise exception 'nutricionista mudou a configuração'; end if;
end $$;
update public.config_cozinha set area_cozinha_id = '10000000-0000-0000-0000-0000000000c0',
                                 area_ajuda_id = '10000000-0000-0000-0000-000000000001';

-- 4. Publica: 3 refeições + 3 "ajudar na refeição" + 1 véspera.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare n int;
begin
  n := public.publicar_cardapio('90000000-0000-0000-0000-000000000001');
  if n <> 7 then raise exception 'esperava 7 tarefas, veio %', n; end if;
end $$;
reset role;
do $$
declare t public.tarefas;
begin
  if (select count(*) from public.tarefas where cardapio_id = '90000000-0000-0000-0000-000000000001') <> 7 then
    raise exception 'tarefas não criadas';
  end if;
  select * into t from public.tarefas where cozinha_chave = 'ref:' || (select segunda from public._t_semana) || ':cafe';
  if t.titulo <> 'Café da manhã' or t.exige_foto <> 'uma' or t.area_id <> '10000000-0000-0000-0000-0000000000c0' then
    raise exception 'tarefa do café errada: % %', t.titulo, t.exige_foto;
  end if;
  if t.instrucoes not like '%Dieta pastosa: Mingau de maisena%Para: Dona Maria (quarto 4)%' then
    raise exception 'instruções sem a dieta pastosa: %', t.instrucoes;
  end if;
  if t.prazo <> ((select segunda from public._t_semana) + time '08:00') at time zone 'America/Sao_Paulo' then
    raise exception 'horário do café errado';
  end if;
  select * into t from public.tarefas where cozinha_chave = 'ref:' || (select segunda from public._t_semana) || ':almoco';
  if t.instrucoes not like E'%\n\nDieta pastosa: Dona Maria%' then
    raise exception 'almoço sem a lista da dieta pastosa: %', t.instrucoes;
  end if;
  select * into t from public.tarefas where cozinha_chave like 'ajuda:%' limit 1;
  if t.area_id <> '10000000-0000-0000-0000-000000000001' or t.exige_foto <> 'nenhuma' or t.instrucoes not like 'Dona Maria%' then
    raise exception 'tarefa de ajuda errada';
  end if;
  select * into t from public.tarefas where cozinha_chave like 'vesp:%';
  if not t.alertar or t.titulo <> 'Véspera: Descongelar frango para amanhã' then
    raise exception 'tarefa de véspera errada: %', t.titulo;
  end if;
end $$;

-- 5. A equipe vê o cardápio publicado; Ana (Higiene) recebe as tarefas de ajuda.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
do $$
begin
  if (select count(*) from public.cardapio_itens) <> 3 then raise exception 'Bia não vê o cardápio publicado'; end if;
  if exists (select 1 from public.tarefas where cozinha_chave is not null) then raise exception 'Bia viu tarefa da cozinha'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$
begin
  if (select count(*) from public.tarefas where cozinha_chave like 'ajuda:%') <> 3 then raise exception 'Ana não vê as tarefas de ajuda'; end if;
end $$;

-- 6. Correção depois de publicar: muda o almoço de terça e tira o almoço de segunda.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
update public.cardapio_itens set prato = 'Arroz com ervilha, feijão'
 where cardapio_id = '90000000-0000-0000-0000-000000000001' and dia = (select segunda + 1 from public._t_semana);
delete from public.cardapio_itens
 where cardapio_id = '90000000-0000-0000-0000-000000000001' and dia = (select segunda from public._t_semana) and refeicao = 'almoco';
select public.publicar_cardapio('90000000-0000-0000-0000-000000000001');
-- Dona Maria deixa de precisar de ajuda: as tarefas de ajuda pendentes somem.
select public.marcar_dieta('20000000-0000-0000-0000-000000000001', true, false);
select public.sincronizar_cozinha_futuro();
do $$
begin
  begin
    update public.cardapios set status = 'rascunho' where id = '90000000-0000-0000-0000-000000000001';
    raise exception 'despublicou';
  exception when raise_exception then
    if sqlerrm not like '%não volta%' then raise; end if;
  end;
  begin
    delete from public.cardapios where id = '90000000-0000-0000-0000-000000000001';
    if found then raise exception 'apagou cardápio publicado'; end if;
  end;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.tarefas where cardapio_id = '90000000-0000-0000-0000-000000000001') <> 3 then
    raise exception 'esperava 3 tarefas depois da correção, veio %',
      (select count(*) from public.tarefas where cardapio_id = '90000000-0000-0000-0000-000000000001');
  end if;
  if (select instrucoes from public.tarefas where cozinha_chave = 'ref:' || (select segunda + 1 from public._t_semana) || ':almoco')
     not like 'Arroz com ervilha, feijão%' then
    raise exception 'tarefa pendente não foi atualizada';
  end if;
end $$;

-- 7. Alerta de quarta: roda sem erro e não repete depois de marcado.
do $$
declare s date := (select segunda + 7 from public._t_semana);
begin
  perform * from public.aviso_cardapio_pendente();
  perform public.marcar_aviso_cardapio(s);
  perform public.marcar_aviso_cardapio(s);
  if exists (select 1 from public.aviso_cardapio_pendente() where semana = s) then raise exception 'aviso repetido'; end if;
end $$;

drop table public._t_semana;
\echo 'test_fase3a_cardapio: todos os testes passaram'
