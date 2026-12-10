-- PAIS.
\set QUIET on
\o /dev/null
set role authenticated;

-- Enfermeira cria o plano e a avaliação anual.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
insert into public.pais_planos (versao, vigencia_inicio, vigencia_fim, rede, metas)
values ('1.0', '2026-01-01', '2027-12-31', '[{"nivel": "Atenção primária", "servico": "UBS Centro"}]', '[{"meta": "Vacinar"}]');
insert into public.pais_avaliacoes (plano_id, ano, acesso) select id, 2026, '{"resultado": "bom"}' from public.pais_planos;
update public.pais_planos set descricao = 'Elaboração inicial', criado_por = null;
do $$
begin
  if (select atualizado_por from public.pais_planos) <> '00000000-0000-0000-0000-0000000000f1' then raise exception 'sem carimbo'; end if;
  if (select criado_por from public.pais_planos) is null then raise exception 'apagou autor'; end if;
  begin
    insert into public.pais_planos (versao, vigencia_inicio, vigencia_fim) values ('2.0', '2026-01-01', '2025-12-31');
    raise exception 'vigência invertida';
  exception when check_violation then null;
  end;
end $$;

-- Supervisor lê, mas não altera.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$
begin
  if (select count(*) from public.pais_planos) <> 1 then raise exception 'supervisor não lê'; end if;
  update public.pais_planos set versao = 'x';
  if exists (select 1 from public.pais_planos where versao = 'x') then raise exception 'supervisor alterou'; end if;
  begin
    insert into public.pais_planos (versao, vigencia_inicio, vigencia_fim) values ('9', '2026-01-01', '2027-01-01');
    raise exception 'supervisor criou';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Cuidadora não vê.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
do $$
begin
  if (select count(*) from public.pais_planos) <> 0 or (select count(*) from public.pais_avaliacoes) <> 0 then raise exception 'cuidadora vê PAIS'; end if;
end $$;

reset role;
delete from public.pais_planos;
\echo 'test_fase3g_pais: todos os testes passaram'
