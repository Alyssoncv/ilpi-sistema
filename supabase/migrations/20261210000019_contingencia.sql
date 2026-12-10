-- Fase 3, parte 6b: Plano de Contingência para Emergências.
-- Um plano por ILPI, revisado todo ano. Toda a equipe pode ler (precisa saber o que fazer);
-- só a enfermeira RT e o administrador alteram. A lista de evacuação sai do sistema.

create table public.plano_contingencia (
  id boolean primary key default true check (id),
  versao text not null default '1.0',
  -- {ponto_encontro, coordenador, substituto, recursos, contatos: [{nome, telefone}],
  --  cenarios: {id: {acoes, responsavel}}, outros_cenarios}
  dados jsonb not null default '{}',
  revisado_em date not null default (now() at time zone 'America/Sao_Paulo')::date,
  proxima_revisao date not null,
  simulado_em date,
  atualizado_por uuid references public.perfis (id) default auth.uid(),
  atualizado_em timestamptz not null default now(),
  check (proxima_revisao > revisado_em)
);

create or replace function public.contingencia_carimbo() returns trigger
language plpgsql as $$
begin
  new.atualizado_por := auth.uid();
  new.atualizado_em := now();
  return new;
end $$;
create trigger plano_contingencia_carimbo before update on public.plano_contingencia
  for each row execute function public.contingencia_carimbo();

-- Lista de evacuação: quem precisa de ajuda para sair primeiro (pela última avaliação de dependência).
create or replace function public.lista_evacuacao()
returns table (residente_id uuid, nome text, quarto text, grau smallint, locomocao text)
language sql stable security definer set search_path = public as $$
  select r.id, r.nome, r.quarto, r.grau_dependencia,
         coalesce(d.respostas ->> 'deambulacao', '')
    from public.residentes r
    left join lateral (
      select a.respostas from public.avaliacoes_dependencia a
       where a.residente_id = r.id order by a.avaliado_em desc, a.criado_em desc limit 1
    ) d on true
   where r.ativo and public.meu_papel() is not null
   order by case coalesce(d.respostas ->> 'deambulacao', '')
              when 'acamado' then 1 when 'cadeira' then 2 when 'ajuda' then 3 when 'equipamento' then 4 else 5 end,
            r.quarto nulls last, r.nome
$$;

alter table public.plano_contingencia enable row level security;
create policy contingencia_ver on public.plano_contingencia for select to authenticated using (public.meu_papel() is not null);
create policy contingencia_criar on public.plano_contingencia for insert to authenticated with check (public.pode_indicadores());
create policy contingencia_editar on public.plano_contingencia for update to authenticated using (public.pode_indicadores()) with check (public.pode_indicadores());
grant select, insert, update on public.plano_contingencia to authenticated;
grant all on public.plano_contingencia to service_role;
revoke execute on function public.lista_evacuacao() from public, anon;
grant execute on function public.lista_evacuacao() to authenticated, service_role;
