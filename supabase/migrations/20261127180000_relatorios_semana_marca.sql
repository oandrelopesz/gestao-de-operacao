-- Marca dos números (marcaNumeros) do relatório na hora em que a IA fez as recomendações.
-- A tela compara com a marca atual: se os números mudaram (sync, ajuste, template, período),
-- avisa e bloqueia o "Copiar para WhatsApp" até refazer. Null = sem marca, tratada como velha. Idempotente.
alter table public.relatorios_semana
  add column if not exists recomendacoes_marca text;
