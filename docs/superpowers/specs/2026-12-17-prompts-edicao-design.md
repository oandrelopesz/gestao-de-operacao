# Prompts para edição: design

Data: 2026-12-17. Pedido do André: uma aba para guardar o prompt de edição de vídeo de cada cliente (design system, elementos, motions, limites e especificações próprios) e copiar rápido para colar na IA.

## Decisões do André

- Aba própria, abaixo da Central de arquivos. Os prompts são escritos por ele; nada é criado a partir de Clientes Ativos.
- Cada prompt tem título, cliente e texto.
- Única integração com clientes: no churn (término imediato ou programado) o prompt some do sistema.
- **Some = escondido, não apagado** (opção 1, aprovada em 17/12): se o cliente voltar, ou o churn foi engano, o prompt reaparece.

## Dados

Tabela `prompts_edicao`: `id uuid pk`, `cliente_id uuid not null references clientes on delete cascade`, `titulo text not null` (não vazio), `conteudo text not null` (não vazio), `criado_em timestamptz`. RLS `so_andre`, sem acesso para `anon`.

Sem coluna de estado, gatilho ou rotina de cron: o sumiço é calculado na leitura.

## Regra de visibilidade

`loadPromptsEdicao` traz o prompt com os dados do cliente e tira os de cliente arquivado ou com `churnEncerrado` (`src/lib/churn.ts`), a mesma regra de Clientes Ativos e do Saldo.

| Cliente | Prompt |
|---|---|
| Ativo ou pausado | aparece |
| Churn imediato, ou sem data de contrato | some na hora |
| Churn programado | aparece até `contrato_ate`, some no dia seguinte |
| Arquivado | some |
| Removido do cadastro | apagado junto (cascade) |

## Tela (`/prompts`)

- Cartões ordenados por cliente e título: título, cliente, começo do texto e botão **Copiar** em destaque. Um clique copia o texto inteiro, exatamente como foi salvo, e o botão confirma com "Copiado".
- Busca tolerante (título, cliente, texto) e filtro por cliente (só os que têm prompt). Os dois voltam no F5 (`useEstadoF5`).
- "Novo prompt" e editar usam a mesma janela: título, cliente (`ClienteSelect`) e texto, todos obrigatórios. Clicar no título do cartão abre a janela com o texto completo. Com texto alterado, clicar fora ou Esc não fecha, para não perder um prompt longo. Se salvar falhar, a janela fica aberta com o texto.
- Cliente pausado não está nos seletores do sistema: ao editar um prompt dele, o cliente atual entra na lista para não aparecer como "fora da lista".
- Apagar pede confirmação e é definitivo.

## Menu

`NAV_GROUPS` (Ferramentas, depois de `/central`) e `GRUPOS_NOVOS` (Clientes, depois de `/central`). Há ordem salva do grupo Ferramentas em `app_config`, e aba nova iria para o fim: a migration insere `/prompts` depois de `/central`.

## Testes

- `npm test` (inclui "toda aba do NAV_GROUPS tem lugar no menu novo") e `tsc`.
- `tools/auditoria-mobile/testar-prompts.mjs`: regra de churn com resposta do banco simulada (sem mexer em cliente real) e criar, copiar, editar e apagar de verdade com um prompt "[TESTE]", em desktop e celular.

## Fora de escopo

Versões do prompt, anexos, etiquetas, vários clientes por prompt, envio direto para a IA.
