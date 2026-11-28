-- Falha do resumo do agendamento fica gravada para aparecer em vermelho na tela Agendar (28/11/2026).
alter table public.relatorios_envio_agendamentos add column if not exists resumo_erro text;
