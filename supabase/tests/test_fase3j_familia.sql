-- Mensagens para a família.
\set QUIET on
\o /dev/null
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
insert into public.familia_mensagens (residente_id, tipo, telefone, texto) values ('20000000-0000-0000-0000-000000000001', 'resumo', '62999990000', 'Olá');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
do $$
begin
  if (select count(*) from public.familia_mensagens) <> 0 then raise exception 'cuidadora vê mensagens'; end if;
  begin
    insert into public.familia_mensagens (tipo, telefone, texto) values ('aviso', '62999990000', 'x');
    raise exception 'cuidadora enviou';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
delete from public.familia_mensagens;
\echo 'test_fase3j_familia: todos os testes passaram'
