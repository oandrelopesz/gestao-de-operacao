# Atendimento: sugestões e alertas do Grok Bot no sistema (desenho, 30/11/2026)

## Problema

Hoje o Grok Bot entrega as sugestões de mensagem e os alertas no grupo "Mensagens semanais" do WhatsApp, vigia de hora em hora se o André aprovou e então envia pelo WhatsApp Business Web. Isso gasta muito token do Grok e demora muito para enviar.

## Objetivo

O Grok continua lendo os chats e escrevendo as sugestões e os alertas, mas entrega tudo ao sistema por HTTP. O André aprova, edita ou descarta na aba nova **Atendimento**, e o sistema dispara pela Evolution, na instância "André Lopes - Business", o mesmo número que está nos grupos dos clientes.

Fica com o Grok, sem mudança: Pix de recarga de terça (envio automático) e o registro diário no Obsidian (20:00).

Sai do Grok: postar sugestões no grupo, vigiar aprovações de hora em hora e enviar mensagens aprovadas.

## Decisões tomadas com o André

- Escopo: sugestões (Effect e Pessoais) e alertas (⏰ sem resposta há 1h, 📩 privado de contato de cliente, 🔷 pedido Spike, 🟣 pedido Alt).
- Aviso: aba no sistema + aviso curto no grupo "Mensagens semanais" com o link da aba. O aviso sai pela instância "André Lopes - API", porque mensagem da Business para o próprio André não faz o celular tocar.
- Entrega do Grok: POST HTTP com JSON e chave própria (testado em 30/11: curl com header funciona dentro das rotinas dele).
- Menções: o sistema tenta casar "@Nome" com os participantes do grupo; o que não casar sai como texto simples e o cartão avisa.
- Abordagem: função própria no Supabase (descartadas: o Grok gravar direto no banco, porque exigiria a chave mestra fora do sistema, e o n8n no meio, que é mais uma peça sem ganho).

## Dados (migration nova, RLS `so_andre` em tudo)

`atendimento_sugestoes`
- `id uuid pk`, `rodada text` (ex.: `effect-2026-12-01`), `cliente text`, `etiqueta text` (`effect`, `pessoal`, `spike`, `alt`)
- `chat_nome text`, `chat_tipo text` (`grupo`, `privado`), `telefone text null`, `jid text null` (resolvido pelo sistema ou escolhido pelo André)
- `texto text` (editável), `texto_original text` (o que o Grok mandou), `motivo text`
- `estado text` (`pendente`, `enviada`, `descartada`, `falhou`, `substituida`), `erro text null`, `aviso_mencao text null`
- `enviada_em timestamptz null`, `criado_em`, `atualizado_em`
- Índice único parcial: um `pendente` por `lower(cliente)`. Sugestão nova do mesmo cliente marca a antiga como `substituida`.

`atendimento_alertas`
- `id uuid pk`, `tipo text` (`sem_resposta`, `privado`, `pedido_spike`, `pedido_alt`), `cliente text`, `etiqueta text`
- `chat_nome text`, `chat_tipo text`, `telefone text null`, `jid text null`
- `ultima_msg_em timestamptz null`, `trecho text`
- `estado text` (`aberto`, `resolvido`), `resolvido_por text null`, `resolvido_em timestamptz null`, `criado_em`
- Índice único parcial: um `aberto` por (`tipo`, `lower(chat_nome)`). Alerta repetido só atualiza horário e trecho, sem novo aviso.

`atendimento_contatos`
- `chat_nome text pk` (minúsculo), `jid text`, `atualizado_em`. Guarda o telefone de privado já informado, para o Grok não precisar abrir o contato de novo.

## Função `atendimento` (edge function, `verify_jwt = false`)

Duas portas de entrada na mesma função:

**Do Grok**, header `x-atendimento-key` (secret `ATENDIMENTO_KEY`, mínimo 32 caracteres, comparação com `iguais`):
- `{ "acao": "sugestoes", "rodada": "effect" | "pessoais", "itens": [{ cliente, etiqueta, chat, tipo, telefone?, texto, motivo }] }`
  Grava, substitui pendentes do mesmo cliente, resolve o `jid` e manda **um** aviso por rodada ("19 sugestões Effect esperando aprovação" + link). Responde `{ ok, gravadas, sem_destino: [chat...], falta_telefone: [chat...] }`, para o Grok saber de quais privados precisa pegar o número na próxima vez.
- `{ "acao": "alerta", tipo, cliente, etiqueta, chat, tipo_chat, telefone?, ultima_msg_em, trecho }`
  Abre o alerta e manda o aviso na hora ("⏰ Neuza há 1h sem resposta" + link). Alerta já aberto só é atualizado.
- `{ "acao": "resolvido", chat, tipo?, por, em }`
  Fecha os alertas abertos daquele chat (ou só do tipo informado). Sem aviso.

**Da aba**, login Google (`acessoLiberado`):
- `{ "acao": "enviar", "ids": [...] }` envia as sugestões, uma a uma, com 2 a 4 s de intervalo, pela instância Business (`EVOLUTION_INSTANCE`), e grava o resultado em cada linha.
- Editar texto, escolher destino, descartar e resolver alerta são gravações diretas da aba no banco (RLS `so_andre`), sem passar pela função.

Resolução de destino:
- Grupo: nome exato (sem diferença de maiúscula e espaços nas pontas) na tabela `relatorios_envio_grupos`. Nenhum ou mais de um grupo com o mesmo nome → `jid` fica vazio e o cartão pede que o André escolha.
- Privado: `telefone` (só dígitos, com 55) → `<dígitos>@s.whatsapp.net`, gravado em `atendimento_contatos`. Sem telefone, procura em `atendimento_contatos` pelo nome do chat.

Antes de cada envio:
- Trava: sem o secret `ATENDIMENTO_LIBERADO=sim`, só envia para os destinos de `ENVIO_TESTE_JIDS` (o mesmo da aba Relatórios). Fora dela, vira `falhou` com "trava de teste".
- Duplicado: mesmo `jid` com mesmo texto `enviada` nas últimas 24 h → não envia, vira `falhou` com "duplicado".
- Menções: em grupo, cada "@Nome" do texto é comparado com os participantes do grupo na Evolution (nome do perfil). Casou → vai no campo `mentioned`; não casou → segue como texto e `aviso_mencao` lista os nomes sem correspondência.

Aviso no "Mensagens semanais": instância API (`RESUMO_INSTANCE` / `RESUMO_INSTANCE_KEY`, já cadastrados) para o grupo do secret novo `ATENDIMENTO_AVISO_JID`. O link é `https://gestao.andrelopes.digital/atendimento`. Falha no aviso não desfaz a gravação: fica registrada e a resposta ao Grok traz `aviso: "falhou: ..."`.

O helper `evo()` da `relatorios-envio` vai para `_comum/evolution.ts`, recebendo instância e chave como parâmetros, e as duas funções passam a usá-lo.

## Aba `/atendimento`

- Entrada no menu com contador (sugestões pendentes + alertas abertos).
- Subaba **Sugestões**: cartões separados em Effect e Pessoais, com filtro por etiqueta e busca (`useBusca`). Cada cartão mostra o cliente, o chat de destino (seletor de grupo quando não resolvido), o texto editável com salvamento sozinho, o motivo, o aviso de menção e o estado. Botões **Enviar** e **Descartar**. Seleção em massa no padrão de Demandas e Links, com **Enviar selecionadas**. Enviadas, descartadas e substituídas ficam numa seção recolhida "Histórico (7 dias)".
- Subaba **Alertas**: lista dos abertos com ícone, cliente, chat, horário da última mensagem, trecho e "há quanto tempo", com o botão **Resolver**. Resolvidos ficam recolhidos com quem resolveu e quando.
- Atualiza sozinha a cada 60 s e ao voltar para a aba.
- Visual seguindo as três aparências do sistema; conferido com playwright-cli no desktop e no celular antes do commit.

## Erros

- Corpo inválido do Grok → 400 com o campo errado (validação pura, testada).
- Chave errada → 401.
- Evolution fora → a sugestão vira `falhou` com a mensagem; botão "Tentar de novo" no cartão.
- Envio parcial de um lote: cada linha guarda o próprio resultado, então reenviar só pega as que falharam.

## Testes

- `node:test` nas regras puras (`supabase/functions/atendimento/regras.ts`): validar corpo, normalizar nome de chat, montar jid de telefone, achar menções e casar com participantes, checar duplicado, montar texto do aviso.
- Ponta a ponta com a trava ligada: POST de sugestões de teste com destino no grupo "teste de relatorios", aprovação e envio pela aba, conferindo a chegada no grupo de teste e o aviso no "Mensagens semanais". Nunca grupo de cliente.
- Visual: playwright-cli, desktop e celular.

## Entrega para o Grok (última etapa)

Depois de a função estar no ar, o André recebe um prompt pronto para mandar ao Grok com a URL, onde guardar a chave, o formato dos três POSTs, a regra liberando a URL na checagem de segurança dele e as mudanças nas rotinas: parar de postar sugestões no grupo, parar o monitor de aprovação, mandar POST nas rodadas de 5:30 e 6:30 e nos alertas, e mandar "resolvido" quando alguém responder.

## Liberação

Com tudo testado na trava, o André confirma e o secret `ATENDIMENTO_LIBERADO=sim` é cadastrado. A partir daí as sugestões vão para os clientes.

## Fora do escopo

Pix de terça, registro diário no Obsidian, sugestões automáticas sem o Grok, reescrita por IA dentro da aba (o André edita o texto à mão).
