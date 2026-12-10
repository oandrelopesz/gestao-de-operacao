# Admin com painéis de todas as abas (spec)

Data: 10/12/2026. Pedido do André: "veja todas as abas que não têm painel de controle na aba de admin e as adicione lá, de forma perfeita, sem erros, veja o que deve ser gerenciado por lá (templates e etc) e coloque". Alcance escolhido: editores que já existem mais as regras fixas mais úteis. Abordagem escolhida: o Admin vira a central.

## Objetivo

Todo ajuste que hoje exige mexer no código, ou que está escondido dentro de uma aba, passa a ter lugar no Admin. A aba continua com o uso do dia a dia e ganha o botão "Configurar no Admin".

## 1. Navegação do Admin

- Hoje: 15 abas horizontais (`SECOES` em `src/routes/_authenticated/admin.tsx`). Com as novas passam de 20.
- Computador: lista lateral agrupada como o menu do sistema (`NAV_GROUPS` em `src/lib/nav.tsx`). Celular: Select no topo com as seções agrupadas.
- A URL continua `/admin?secao=x`; os links antigos valem. O `validateSearch` que abre "swipe" após o OAuth do Google continua.
- Seções atuais mudam de lugar, não de conteúdo. Busca por nome de seção.

## 2. Regras em app_config

- Uma chave por conjunto: `crm_regras`, `financeiro_regras`, `nps_faixas`. Sem a chave vale o padrão atual (nada muda ao publicar).
- Front: `useConfig` (`src/lib/appConfig.ts`). Edge functions: helper em `supabase/functions/_shared/`. Views do banco: função SQL `app_config_num('chave', padrão)` (e `app_config_json` quando precisar).
- Validação na gravação (faixas em ordem, números positivos, mínimo de itens) e botão "Restaurar padrão" por card.
- A divergência do NPS (`clientes_view`/`get_nps_categoria` com 45/35/25 contra 40/30/20 na tela) some: tela e banco leem `nps_faixas`.
- Financeiro: a tolerância de 5 dias existe em `src/lib/financeiro.ts` e na view `20261010160000_financeiro_view_cobranca_ate.sql`; as duas passam a ler `financeiro_regras`.
- CRM: as constantes duplicadas em `src/lib/crm*.ts` e `supabase/functions/_shared/` (cadência, horários dos pontos, motivos, faixas, durações, lembretes do Meet, texto do convite, teto de tentativas) passam a ler `crm_regras`; a função `planilha` valida o faturamento pelas mesmas faixas.

## 3. Seções novas

| Seção | Grupo | Conteúdo |
|---|---|---|
| Checklist | Operação | `TemplatesChecklist` e `PassosPadrao` |
| CRM | Comercial | Colunas do funil (`ConfigurarColunas` sem depender de `useCrm`) e `crm_regras` |
| Taxas | Ferramentas | Modelos de taxa (`taxas_templates`) |
| Fluxogramas | Ferramentas | `TemasLista` com `apiTemasFluxo` |
| Relatórios | Operação | Métricas, visibilidade, sequências e modelos de envio |
| Atendimento | Operação | Destinos e ocultos de WhatsApp (compartilhado com Relatórios e Checklist) |
| Financeiro | Comercial | Dias de tolerância |
| NPS | Operação | Faixas de classificação |

Fora do alcance: Saldo (entra com o plano do saldo real), Agenda, Lembretes, Clientes, Fireflies, Central, Hoje, Dashboard.

Ligação com as abas: botão "Configurar no Admin" (`/admin?secao=x`) em Checklist, CRM, Taxas, Fluxogramas, Relatórios, Atendimento, Financeiro e NPS. Ficam nas abas: chips de Taxas, "Salvar como passo padrão", conta e destino por cliente.

## 4. Entrega e testes

Cinco commits publicados e conferidos com playwright-cli (3 aparências, claro e escuro, computador e celular):
1. Navegação nova e infraestrutura de regras.
2. Seções que só movem editores (Checklist, Taxas, Fluxogramas, Relatórios, Atendimento).
3. NPS e Financeiro.
4. CRM.
5. Botões "Configurar no Admin", nota do cofre `admin.md`, issue.

Testes: unitários para validação e padrões das regras (padrão = valor atual); um roteiro de tela por seção que edita, confere o efeito na aba e restaura o padrão. Sem envio de WhatsApp.

## Riscos

- Front, funções e banco precisam ler a mesma chave; cada etapa confere os três.
- Tabela ou policy nova: só `so_andre`. Migrations só por `tools/migracao/aplicar-migration.mjs`.
- Dados de teste com sufixo "(teste)" e apagados no fim.
