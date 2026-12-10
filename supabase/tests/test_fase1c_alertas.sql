-- Alertas e escolha de quem prepara a visita.
\set QUIET on
\o /dev/null

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
-- Visita com preparo atribuído à Bia (limpeza): a tarefa vai para ela, 15 min antes, com alerta.
insert into public.visitas (id, residente_id, visitante_nome, inicio, fim, preparo_responsavel_id, criado_por) values
  ('50000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'Ana',
   now() + interval '10 minutes', now() + interval '70 minutes',
   '00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000b');
-- Visita sem tarefa de preparo.
insert into public.visitas (id, residente_id, visitante_nome, inicio, fim, preparo_criar, criado_por) values
  ('50000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 'Rui',
   now() + interval '2 days', now() + interval '2 days 1 hour', false, '00000000-0000-0000-0000-00000000000b');
do $$
declare t public.tarefas;
begin
  select * into t from public.tarefas where visita_id = '50000000-0000-0000-0000-000000000002';
  if t.responsavel_id <> '00000000-0000-0000-0000-00000000000d' then raise exception 'responsável errado'; end if;
  if t.area_id <> '10000000-0000-0000-0000-000000000002' then raise exception 'área deveria ser a da pessoa'; end if;
  if not t.alertar then raise exception 'preparo de visita deveria alertar'; end if;
  if exists (select 1 from public.tarefas where visita_id = '50000000-0000-0000-0000-000000000003') then
    raise exception 'visita sem preparo criou tarefa';
  end if;
  begin
    perform * from public.alertas_pendentes();
    raise exception 'usuário comum chamou alertas_pendentes';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Inscrição de notificação: cada um só gerencia a própria.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
insert into public.push_inscricoes (perfil_id, endpoint, p256dh, auth)
  values ('00000000-0000-0000-0000-00000000000d', 'https://push.exemplo/1', 'k', 'a');
do $$
begin
  begin
    insert into public.push_inscricoes (perfil_id, endpoint, p256dh, auth)
      values ('00000000-0000-0000-0000-00000000000c', 'https://push.exemplo/2', 'k', 'a');
    raise exception 'inscreveu outra pessoa';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- O alerta aparece quando chega o prazo e vai só para a Bia.
update public.visitas set inicio = now() + interval '10 minutes'
  where id = '50000000-0000-0000-0000-000000000002'; -- prazo = agora - 5 min
do $$
begin
  if (select count(*) from public.alertas_pendentes()) <> 1 then
    raise exception 'esperava 1 alerta, veio %', (select count(*) from public.alertas_pendentes());
  end if;
  if (select perfil_id from public.alertas_pendentes()) <> '00000000-0000-0000-0000-00000000000d' then
    raise exception 'alerta para a pessoa errada';
  end if;
  update public.tarefas set alerta_enviado_em = now() where visita_id = '50000000-0000-0000-0000-000000000002';
  if exists (select 1 from public.alertas_pendentes()) then raise exception 'alerta repetido'; end if;
end $$;

\echo 'test_fase1c_alertas: todos os testes passaram'
