-- Plano de contingência.
\set QUIET on
\o /dev/null
set role authenticated;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
insert into public.plano_contingencia (proxima_revisao, dados) values (current_date + 365, '{"ponto_encontro": "Portão da frente"}');
do $$
begin
  if (select count(*) from public.lista_evacuacao()) < 1 then raise exception 'lista vazia'; end if;
  begin
    update public.plano_contingencia set proxima_revisao = revisado_em - 1;
    raise exception 'revisão no passado';
  exception when check_violation then null;
  end;
end $$;

-- Cuidadora comum lê o plano e a lista, mas não altera.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$
begin
  if (select dados ->> 'ponto_encontro' from public.plano_contingencia) <> 'Portão da frente' then raise exception 'equipe não lê'; end if;
  if (select count(*) from public.lista_evacuacao()) < 1 then raise exception 'equipe não vê lista'; end if;
  update public.plano_contingencia set versao = 'x';
  if (select versao from public.plano_contingencia) = 'x' then raise exception 'equipe alterou'; end if;
end $$;

-- Supervisor também não altera.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
update public.plano_contingencia set versao = 'y';
do $$ begin if (select versao from public.plano_contingencia) = 'y' then raise exception 'supervisor alterou'; end if; end $$;

reset role;
delete from public.plano_contingencia;
\echo 'test_fase3h_contingencia: todos os testes passaram'
