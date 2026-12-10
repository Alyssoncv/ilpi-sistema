-- Permissões explícitas. Projetos novos do Supabase podem não liberar as tabelas
-- automaticamente para a API. O acesso a cada linha continua controlado pelas regras (RLS).
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to authenticated, service_role;
-- Funções que não devem ser chamadas por visitantes sem login.
revoke execute on function public.gerar_tarefas(date) from anon;
revoke execute on function public.registrar_execucao(uuid, uuid, public.resultado_execucao, text, jsonb, timestamptz) from anon;
revoke execute on function public.conferir_tarefa(uuid, public.decisao_conferencia, text) from anon;
