-- ZORVIA — índices de cobertura para chaves estrangeiras
-- Corrige os dois avisos de FKs sem índice identificados pelo Supabase Advisor.
-- Operação aditiva: não altera dados nem políticas de acesso.

create index if not exists audit_events_actor_user_id_idx
  on public.audit_events (actor_user_id);

create index if not exists customer_visits_created_by_idx
  on public.customer_visits (created_by);
