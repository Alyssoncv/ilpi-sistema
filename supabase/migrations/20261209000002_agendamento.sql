-- Gera automaticamente as tarefas de hoje e de amanhã, todo dia às 00:05 (horário de Brasília).
-- Requer a extensão pg_cron (disponível no Supabase em Database > Extensions).
-- Gerar também o dia seguinte garante tarefas do turno da noite e cobre falhas pontuais;
-- gerar_tarefas ignora o que já existe.

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule(
      'gerar-tarefas-diarias',
      '5 3 * * *', -- 03:05 UTC = 00:05 em America/Sao_Paulo
      $job$
        select public.gerar_tarefas((now() at time zone 'America/Sao_Paulo')::date);
        select public.gerar_tarefas((now() at time zone 'America/Sao_Paulo')::date + 1);
      $job$
    );
  else
    raise notice 'pg_cron indisponível: agende public.gerar_tarefas manualmente.';
  end if;
end $$;
