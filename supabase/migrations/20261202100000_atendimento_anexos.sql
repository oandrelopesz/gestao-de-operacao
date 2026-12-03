-- Anexos (foto, vídeo, áudio, documento) na mensagem agendada: lista de { chave, nome, mime, tamanho, documento }.
-- Os arquivos ficam no R2 (módulo "atendimento"); a função `atendimento` apaga o arquivo quando nenhuma mensagem pendente o usa mais.
alter table public.atendimento_sugestoes add column if not exists anexos jsonb not null default '[]'::jsonb;
