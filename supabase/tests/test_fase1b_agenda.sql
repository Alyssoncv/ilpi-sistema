-- Testes da agenda (roda depois de test_fase1.sql, na mesma base).
\set QUIET on
\o /dev/null

update public.config_agenda set area_preparo_visita_id = '10000000-0000-0000-0000-000000000001',
  area_consultas_id = '10000000-0000-0000-0000-000000000001';

-- Supervisor agenda visita e consulta.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
insert into public.visitas (id, residente_id, visitante_nome, parentesco, inicio, fim, criado_por) values
  ('50000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'João', 'Filho',
   '2026-12-12 18:00+00', '2026-12-12 19:00+00', '00000000-0000-0000-0000-00000000000b');
insert into public.consultas (id, residente_id, tipo, descricao, local_tipo, data_hora, preparo, preparo_em, criado_por)
values ('60000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'exame', 'Hemograma',
  'externa', '2026-12-13 11:00+00', 'Jejum de 8 horas', '2026-12-13 01:00+00', '00000000-0000-0000-0000-00000000000b');

do $$
begin
  if (select count(*) from public.tarefas where visita_id = '50000000-0000-0000-0000-000000000001') <> 1 then
    raise exception 'visita deveria gerar 1 tarefa de preparo';
  end if;
  if (select prazo from public.tarefas where visita_id = '50000000-0000-0000-0000-000000000001') <> '2026-12-12 17:30+00' then
    raise exception 'preparo da visita deveria ser 30 min antes';
  end if;
  if (select count(*) from public.tarefas where consulta_id = '60000000-0000-0000-0000-000000000001') <> 2 then
    raise exception 'consulta com preparo deveria gerar 2 tarefas';
  end if;
  if (select prazo from public.tarefas where consulta_id = '60000000-0000-0000-0000-000000000001' and titulo like 'Acompanhar%')
     <> '2026-12-13 10:00+00' then
    raise exception 'saída para consulta externa deveria ser 1h antes';
  end if;
end $$;

-- Remarcar a visita refaz a tarefa; cancelar remove.
update public.visitas set inicio = '2026-12-12 20:00+00', fim = '2026-12-12 21:00+00'
  where id = '50000000-0000-0000-0000-000000000001';
do $$
begin
  if (select prazo from public.tarefas where visita_id = '50000000-0000-0000-0000-000000000001') <> '2026-12-12 19:30+00' then
    raise exception 'remarcação não atualizou a tarefa';
  end if;
end $$;
update public.consultas set status = 'cancelada' where id = '60000000-0000-0000-0000-000000000001';
do $$
begin
  if exists (select 1 from public.tarefas where consulta_id = '60000000-0000-0000-0000-000000000001') then
    raise exception 'cancelar consulta deveria remover tarefas pendentes';
  end if;
end $$;

-- Colaboradora vê a agenda, não edita, mas registra chegada do visitante.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$
begin
  if (select count(*) from public.visitas) <> 1 then raise exception 'colaboradora deveria ver a visita'; end if;
  update public.visitas set visitante_nome = 'X';
  if found then raise exception 'colaboradora editou visita'; end if;
  if exists (select 1 from public.consulta_anexos) then raise exception 'colaboradora vê anexos'; end if;
  perform public.registrar_presenca_visita('50000000-0000-0000-0000-000000000001', 'chegada');
  if (select status from public.visitas) <> 'realizada' then raise exception 'chegada não marcou realizada'; end if;
  begin
    perform public.remover_tarefas_pendentes(null, null);
    raise exception 'colaboradora chamou função interna';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('documentos', 'x/y.pdf');
    raise exception 'colaboradora enviou documento';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

\echo 'test_fase1b_agenda: todos os testes passaram'
