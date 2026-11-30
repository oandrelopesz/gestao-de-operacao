-- "Enviar sem o descritivo": a semana do cliente vale só com dados e próximos passos (a descrição é ignorada). Idempotente.
alter table public.relatorios_semana
  add column if not exists sem_descricao boolean not null default false;
