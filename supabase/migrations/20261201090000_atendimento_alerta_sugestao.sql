-- Alerta do Grok passa a vir com a mensagem sugerida para responder (30/11/2026).
alter table public.atendimento_alertas add column if not exists sugestao text not null default '';
