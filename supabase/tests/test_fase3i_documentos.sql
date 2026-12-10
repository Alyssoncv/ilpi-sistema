-- Documentos com validade.
\set QUIET on
\o /dev/null
set role authenticated;

-- Enfermeira RT cadastra e renova.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
insert into public.documentos (id, tipo, nome, validade) values ('d0000000-0000-0000-0000-000000000001', 'alvara_sanitario', 'Licença sanitária 2026', current_date + 10);
insert into public.documentos (tipo, nome, validade, renovado_de) values ('alvara_sanitario', 'Licença sanitária 2027', current_date + 375, 'd0000000-0000-0000-0000-000000000001');
insert into public.documentos (tipo, nome, validade) values ('dedetizacao', 'Dedetização', current_date - 1);
do $$
begin
  if (select ativo from public.documentos where id = 'd0000000-0000-0000-0000-000000000001') then raise exception 'renovação não arquivou'; end if;
  if (select count(*) from public.documentos where ativo) <> 2 then raise exception 'ativos errados'; end if;
  begin
    insert into public.documentos (tipo, nome, emitido_em, validade) values ('x', 'x', '2026-02-01', '2026-01-01');
    raise exception 'validade antes da emissão';
  exception when check_violation then null;
  end;
end $$;

-- Supervisor sem liberação não vê nem libera.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$
begin
  if (select count(*) from public.documentos) <> 0 then raise exception 'supervisor vê sem liberação'; end if;
  begin
    perform public.liberar_documentos('00000000-0000-0000-0000-00000000000b', true);
    raise exception 'supervisor se liberou';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.documentos_acessos (documento_id) values ('d0000000-0000-0000-0000-000000000001');
    raise exception 'registrou acesso sem liberação';
  exception when insufficient_privilege then null;
  end;
end $$;

-- RT libera o supervisor: ele vê e o acesso fica registrado, mas não cadastra.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select public.liberar_documentos('00000000-0000-0000-0000-00000000000b', true);
do $$ begin if (select count(*) from public.equipe_documentos() where ve_documentos) <> 1 then raise exception 'lista da equipe'; end if; end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
insert into public.documentos_acessos (documento_id) values ('d0000000-0000-0000-0000-000000000001');
do $$
begin
  if (select count(*) from public.documentos) <> 3 then raise exception 'liberado não vê'; end if;
  begin
    insert into public.documentos (tipo, nome) values ('x', 'x');
    raise exception 'supervisor cadastrou';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.equipe_documentos()) <> 0 then raise exception 'supervisor vê a equipe'; end if;
end $$;

-- Avisos: vencido e a vencer, uma vez só.
reset role;
do $$
declare n int;
begin
  select count(distinct chave) into n from public.alertas_documentos_pendentes();
  if n <> 1 then raise exception 'avisos: %', n; end if; -- só a dedetização (a licença nova vence em 375 dias)
  perform public.marcar_alertas_documentos(array(select chave from public.alertas_documentos_pendentes()));
  if exists (select 1 from public.alertas_documentos_pendentes()) then raise exception 'aviso repetido'; end if;
end $$;
update public.perfis set ve_documentos = false;
delete from public.documentos_acessos;
update public.documentos set renovado_de = null;
delete from public.documentos;
\echo 'test_fase3i_documentos: todos os testes passaram'
