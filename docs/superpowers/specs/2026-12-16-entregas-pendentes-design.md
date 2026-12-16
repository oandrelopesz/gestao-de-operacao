# Entregas pendentes: design

Data: 2026-12-16. Pedido do André: guardar no sistema o que será entregue ao cliente depois (PDF, link, análise, áudio, pasta), agendar o envio pelo WhatsApp em escada de passos, e usar a mesma aba para passar arquivos entre PC, MacBook e celular. Tudo temporário.

## Decisões do André

- Envio direto ao cliente, com agendamento, na própria aba.
- Escada de passos ordenada: texto, áudio, arquivo, vários de cada, em qualquer ordem. Cada passo pode ser cancelado ou reordenado sozinho. Áudio gravado ali mesmo.
- Colar (Ctrl+V ou Cmd+V) cria o passo na hora. Arrastar arquivo ou pasta também.
- Cliente opcional: sem cliente a entrega é pessoal (transferência entre aparelhos).
- Texto solto com botão Copiar.
- Validade padrão de 2 dias, prolongável de 1 a 15 (mesmo seletor do Transcritor).
- O que foi enviado ao cliente é apagado logo em seguida (passo e arquivo). Só o que ainda não saiu fica, por 2 dias, prolongável até 15. Quando o último passo sai, a entrega some. (Revisado em 16/12: antes era "Entregue" até vencer.)
- Fora de escopo: compartilhar do iPhone para o sistema (o Safari não permite), entrega recorrente, editar imagem ou áudio depois de gravado.

## Visão geral

Aba nova `/entregas` ("Entregas pendentes") em Ferramentas, perto de Arquivos e Central. O envio **não** ganha motor novo: cada passo vira uma linha em `atendimento_sugestoes` (motivo "Mensagem avulsa"), que o `tick` do Atendimento já envia, com trava de destinos, pausa aleatória, bloqueio de duplicado, destino do cliente e cancelamento.

## Dados

Migration nova (aplicar com `npx supabase db push`, tabelas com RLS `so_andre`, como as demais).

`entregas`
- `id uuid pk`, `titulo text not null`, `cliente_id uuid null references clientes on delete set null`
- `validade_dias int not null default 2 check (1..15)`, `expira_em timestamptz not null`
- `criado_em`, `atualizado_em`

`entrega_passos`
- `id uuid pk`, `entrega_id uuid references entregas on delete cascade`, `ordem int not null`
- `tipo text check in ('texto','audio','arquivo')`
- `texto text null` (passo texto; também a legenda do passo arquivo)
- `anexo jsonb null` = `{ chave, nome, mime, tamanho, documento }` (mesmo formato de `atendimento_sugestoes.anexos`)
- `sugestao_id uuid null references atendimento_sugestoes on delete set null` (preenchido ao agendar)
- `criado_em`

Estado do passo (derivado, não gravado): sem `sugestao_id` = rascunho; senão o `estado` da sugestão (`agendada`, `enviando`, `falhou`). Passo enviado não existe mais (é apagado). Estado da entrega (derivado): sem cliente = pessoal; com cliente e nenhum passo agendado = rascunho; algum agendado ou enviando = agendada; falha em algum = com falha.

Trigger `AFTER UPDATE` em `atendimento_sugestoes`: quando `estado` vira `enviada`, apaga o `entrega_passos` ligado (`sugestao_id = new.id`) e, se a entrega ficou sem passos, apaga a entrega.

Arquivos no R2, módulo novo `entregas`, chave `entregas/<entrega_id>/<passo_id>-<nome limpo>`. Módulo registrado em `MODULOS` da função `r2` e em `src/lib/r2Chaves.ts`. Sem bucket antigo no Supabase.

## Front

- Rota `src/routes/_authenticated/entregas.tsx`, componentes em `src/components/entregas/`, dados em `src/lib/entregas.ts`, regras puras em `src/lib/entregasRegras.ts` (com `entregasRegras.test.ts`).
- Lista de entregas (Pendentes, Entregues, Pessoais), busca tolerante (`useBusca`), contador de validade com o seletor de 1 a 15 dias (extrair `ValidadeEscolha` do Transcritor para reutilizar, sem copiar).
- Dentro da entrega: a escada. Arrastar para reordenar (`useSensoresArrastar`, já faz o toque longo no celular), apagar passo, editar texto, Copiar, Baixar, "Baixar tudo (.zip)" (fflate, como a Central).
- Adicionar passo: botão Texto, botão Gravar áudio (reaproveitar `GravadorAudio`), botão Arquivo, arrastar arquivo ou pasta, colar. Pasta vira um passo por arquivo, com o caminho relativo no nome. Upload direto ao R2 com barra de progresso (`enviarR2`); limite de 100 MB por arquivo, como no Atendimento. Texto colado vira passo texto; imagem colada vira passo arquivo.
- Com cliente: "Enviar agora" e "Agendar" (data e hora). Sem destino ligado ao cliente, a aba avisa e aponta para a subaba Clientes do Atendimento.
- Regra de legenda: texto logo antes de um arquivo é um passo separado. Passo arquivo pode ter legenda própria (campo `texto`), no mesmo comportamento já existente.
- Celular: layout em uma coluna, alvos de toque de 40 px, regra de `max-lg:` do guia mobile. Colar só no desktop e no teclado externo; no celular o envio é pelo botão.

## Envio e cancelamento

Ações novas na função `atendimento` (porta da aba, login Google):

- `entrega_agendar { entrega_id, quando }`: lê a entrega e os passos ainda sem sugestão ativa, pega o destino do cliente em `relatorios_envio_destinos` (mesma regra de `avulsa`), cria uma linha em `atendimento_sugestoes` por passo com o mesmo `lote` e `agendada_para = quando + ordem segundos`, e grava `sugestao_id` no passo. Passo texto vai como `texto`; áudio e arquivo vão como `anexos` de um item, usando `tipoDoAnexo` e `planoDeEnvio` já existentes. "Enviar agora" é `quando = agora`.
- `entrega_cancelar { passo_ids }`: descarta as sugestões ligadas que ainda estão `agendada` e zera `sugestao_id`; o passo volta a rascunho na escada (arquivo mantido, dá para reagendar ou apagar o passo). Passo enviando não cancela.
- `entrega_reordenar { entrega_id, ordem: [passo_id...] }`: regrava `ordem` e, para passos ainda `agendada`, o `agendada_para` pela nova posição (a partir do menor horário ainda pendente). 

A ordem entre passos depende do `tick`, que já ordena por `agendada_para` e depois `criado_em`. O resumo de lote que o `fecharLote` manda ao André passa a valer também para a entrega (mesmo `lote`).

Ponto de integração: `liberarAnexos` apaga do R2 o arquivo assim que a mensagem sai, o que agora é o comportamento desejado. Na rota de **cancelar** ele passa a ignorar chaves `entregas/` (parâmetro), porque o passo cancelado volta a rascunho e precisa do arquivo.

## Validade e faxina

- Novo job `pg_cron` de hora em hora chama `atendimento` com `{ acao: "limpar_entregas" }` (padrão do `instagram-passo`: `net.http_post` com a chave do projeto, `x-cron-key`).
- `limpar_entregas`: apaga as entregas com `expira_em < now()` **exceto** as que tenham passo ligado a sugestão `agendada` ou `enviando`; apaga antes os arquivos do R2 (`apagar` por prefixo listado), depois a linha (cascade nos passos). Sem lixeira.
- Prolongar validade (também em entrega pessoal): `expira_em = now() + N dias`, N de 1 a 15, renovável.
- Entrega agendada para depois da validade: ao agendar, se `quando` passa de `expira_em`, a validade é estendida para `quando + 2 dias` (a entrega não some antes de sair).

## Trava e segurança

- A trava `ATENDIMENTO_LIBERADO` e a lista de destinos de teste continuam valendo, porque o envio passa pelo mesmo `enviarUma`.
- Teste real só para o grupo de teste e para o contato do André, usando clientes `[TESTE] ...` (nunca grupo de cliente), apagados no fim.
- Sem login novo: RLS `so_andre` nas duas tabelas e o acesso à função `atendimento` já exige a sessão.

## Testes

- Regras puras (`entregasRegras.test.ts`): estado derivado da entrega e do passo, quais passos podem ser cancelados, nova ordem e horários na reordenação, cálculo de validade e de extensão por agendamento, nome limpo da chave.
- Trigger: passo e entrega somem quando a sugestão vira `enviada`; cancelar mantém o arquivo.
- Tela, no site publicado (o R2 só aceita upload vindo do site): `tools/auditoria-mobile/testar-entregas.mjs`, desktop e celular, sem rolagem lateral, com colar, arrastar, gravar, agendar, reordenar, cancelar um passo, e envio real ao grupo de teste.
- `npm test`, `tsc` e conferência com playwright-cli antes do commit.

## Riscos e pontos a conferir na implementação

- O `unique index atendimento_sugestoes_pendente` só vale para `pendente`; passos entram direto como `agendada`, sem conflito.
- O `chatsDoDia` do Grok vai pular o chat do cliente quando houver passos agendados para hoje: comportamento desejado.
- Bloqueio de duplicado em 24 h pode barrar o mesmo texto repetido no mesmo chat: o passo fica `falhou` com o motivo, visível na escada.
- Colar imagem depende do navegador entregar o arquivo no evento `paste`; testar no Chrome e no Safari.
- Registrar no cofre (módulo `entregas`, nota técnica do R2, decisão) ao fim de cada entrega.
