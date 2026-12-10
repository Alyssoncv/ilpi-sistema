-- Fase 3, parte 6c: documentos da ILPI com validade (alvarás, bombeiros, dedetização, contratos...).
-- Regra do Alysson: todos os documentos ficam no sistema; só vê quem a RT liberar.
-- A enfermeira RT e o administrador sempre veem, cadastram e liberam o acesso.
-- Cada abertura de arquivo fica registrada. Aviso 30 dias antes de vencer e no vencimento.

alter table public.perfis add column ve_documentos boolean not null default false;

create or replace function public.pode_ver_documentos() returns boolean
language sql stable security definer set search_path = public as $$
  select public.pode_indicadores()
      or coalesce((select ve_documentos from public.perfis where id = auth.uid() and ativo), false)
$$;

create table public.documentos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (length(trim(tipo)) > 0),
  nome text not null check (length(trim(nome)) > 0),
  numero text,
  orgao text,
  emitido_em date,
  validade date,
  arquivo text,
  observacao text,
  ativo boolean not null default true,
  renovado_de uuid references public.documentos (id),
  criado_por uuid references public.perfis (id) default auth.uid(),
  criado_em timestamptz not null default now(),
  check (validade is null or emitido_em is null or validade >= emitido_em)
);
create index documentos_ativos on public.documentos (validade) where ativo;

-- Ao renovar, o documento anterior sai da lista (fica no histórico).
create or replace function public.documento_renovado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.renovado_de is not null then
    update public.documentos set ativo = false where id = new.renovado_de;
  end if;
  return new;
end $$;
create trigger documentos_renovar after insert on public.documentos
  for each row execute function public.documento_renovado();

create table public.documentos_acessos (
  id bigint generated always as identity primary key,
  documento_id uuid not null references public.documentos (id),
  perfil_id uuid not null references public.perfis (id) default auth.uid(),
  em timestamptz not null default now()
);

-- A RT libera ou tira o acesso de alguém da equipe.
create or replace function public.liberar_documentos(p_perfil uuid, p_liberar boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode_indicadores() then
    raise exception 'Só a enfermeira RT ou o administrador libera o acesso aos documentos' using errcode = '42501';
  end if;
  update public.perfis set ve_documentos = p_liberar where id = p_perfil;
end $$;

create or replace function public.equipe_documentos()
returns table (id uuid, nome text, papel public.papel, ve_documentos boolean, sempre boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.papel, p.ve_documentos, (p.papel = 'admin' or p.aprova_receitas)
    from public.perfis p
   where p.ativo and public.pode_indicadores()
   order by p.nome
$$;

-- Avisos: vence em 30 dias e venceu (para a RT e o admin).
create or replace function public.alertas_documentos_pendentes()
returns table (chave text, titulo text, corpo text, url text, perfil_id uuid)
language sql stable security definer set search_path = public as $$
  with quem as (select id from public.perfis where ativo and (papel = 'admin' or aprova_receitas)),
  hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  avisos as (
    select 'doc-' || x.id::text || case when x.validade < h.d then '-venc' else '-30' end as chave,
           case when x.validade < h.d then 'Documento vencido: ' else 'Documento vence em breve: ' end || x.nome as titulo,
           'Validade ' || to_char(x.validade, 'DD/MM/YYYY') || '. Renove e anexe o novo no sistema.' as corpo
      from public.documentos x cross join hoje h
     where x.ativo and x.validade is not null and x.validade <= h.d + 30
  )
  select a.chave, a.titulo, a.corpo, '/documentos', q.id
    from avisos a cross join quem q
   where not exists (select 1 from public.cuidados_avisos v where v.chave = a.chave)
$$;

create or replace function public.marcar_alertas_documentos(p_chaves text[]) returns void
language sql security definer set search_path = public as $$
  insert into public.cuidados_avisos (chave) select c from unnest(p_chaves) c where c like 'doc-%' on conflict do nothing
$$;

alter table public.documentos enable row level security;
alter table public.documentos_acessos enable row level security;
create policy documentos_inst_ver on public.documentos for select to authenticated using (public.pode_ver_documentos());
create policy documentos_inst_criar on public.documentos for insert to authenticated
  with check (public.pode_indicadores() and criado_por = auth.uid());
create policy documentos_inst_editar on public.documentos for update to authenticated
  using (public.pode_indicadores()) with check (public.pode_indicadores());
create policy documentos_acessos_criar on public.documentos_acessos for insert to authenticated
  with check (perfil_id = auth.uid() and public.pode_ver_documentos());
create policy documentos_acessos_ver on public.documentos_acessos for select to authenticated using (public.pode_indicadores());

grant select, insert, update on public.documentos to authenticated;
grant select, insert on public.documentos_acessos to authenticated;
grant all on public.documentos, public.documentos_acessos to service_role;
revoke execute on function public.alertas_documentos_pendentes(), public.marcar_alertas_documentos(text[]) from public, anon, authenticated;
grant execute on function public.alertas_documentos_pendentes(), public.marcar_alertas_documentos(text[]) to service_role;
revoke execute on function public.liberar_documentos(uuid, boolean), public.equipe_documentos() from public, anon;
grant execute on function public.liberar_documentos(uuid, boolean), public.equipe_documentos(), public.pode_ver_documentos() to authenticated;

-- Arquivos num bucket próprio (o bucket "documentos" é aberto aos gestores).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('institucional', 'institucional', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
create policy institucional_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'institucional' and public.pode_indicadores());
create policy institucional_ver on storage.objects for select to authenticated
  using (bucket_id = 'institucional' and public.pode_ver_documentos());
