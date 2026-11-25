-- Recomendações e frase final da IA, por cliente (texto da semana). Idempotente.
alter table public.relatorios_semana
  add column if not exists recomendacoes jsonb not null default '[]'::jsonb,
  add column if not exists fechamento text not null default '';
