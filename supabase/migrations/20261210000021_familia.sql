-- Fase 3, parte 6d: mensagens para a família pelo WhatsApp (sem login da família, sem custo).
-- O sistema monta o texto e abre o WhatsApp do celular de quem envia; aqui fica só o registro
-- de que a mensagem foi preparada (comunicação com a família, RDC 502 art. 42).

create table public.familia_mensagens (
  id uuid primary key default gen_random_uuid(),
  residente_id uuid references public.residentes (id),
  tipo text not null check (tipo in ('resumo', 'intercorrencia', 'aviso', 'visita', 'livre')),
  destinatario text,
  telefone text not null,
  texto text not null check (length(trim(texto)) > 0),
  registro_id uuid references public.registros_prontuario (id),
  enviado_por uuid not null default auth.uid() references public.perfis (id),
  em timestamptz not null default now()
);
create index familia_mensagens_residente on public.familia_mensagens (residente_id, em desc);

alter table public.familia_mensagens enable row level security;
create policy familia_ver on public.familia_mensagens for select to authenticated using (public.pode_editar_ficha());
create policy familia_criar on public.familia_mensagens for insert to authenticated
  with check (public.pode_editar_ficha() and enviado_por = auth.uid());
grant select, insert on public.familia_mensagens to authenticated;
grant all on public.familia_mensagens to service_role;
