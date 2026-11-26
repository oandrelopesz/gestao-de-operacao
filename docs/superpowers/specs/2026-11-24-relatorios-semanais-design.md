# Aba Relatórios semanais: spec da Fase 1 (24/11/2026)

Protótipo visual aprovado em `src/routes/prototipo-relatorios.tsx` (descartável). Decisões anteriores em `_decisions/2026-11-24-aba-relatorios-semanais-desenho.md` do cofre.

## Objetivo
Cortar a hora de sexta com 45 a 60 relatórios: o sistema puxa os números, o André escreve a semana, o sistema gera no formato dele, e grava no vault de cada cliente sem falha.

## Fora da Fase 1
Token da API do Google Ads (MCC), API do TikTok (só CSV), histórico no sistema, envio pelo WhatsApp.

## Fontes de dados
- **Google Ads:** script por conta (Google Ads Scripts) roda de hora em hora e envia linhas campanha x dia dos últimos 60 dias por `UrlFetchApp` para uma edge function `relatorios-ingest` (header `x-relatorios-key`, chave em `%USERPROFILE%\.gestao\`). Só pede as métricas do template do cliente. Alcance e frequência não somam: o script consulta o período inteiro quando o template os pede.
- **Meta (API, decisão de 25/11/2026):** edge function `relatorios-meta`, só leitura (`ads_read`), a única que chama a Graph API. 1 app "Gestor Pro Relatorios", 1 Usuário do Sistema por BM, 1 token por BM em secret (`META_TOKEN_ANDRE_LOPES`, `_ALT`, `_EFFECT`, `_SPIKE`; o `META_TOKEN` do Instagram não entra). Tabela `relatorios_meta_bms` (BM -> nome do secret); a conta de anúncio aponta para a BM por `relatorios_contas.grupo`. Ação `validar` lista as contas que cada token enxerga e as registra (sem cliente); ação `sincronizar` grava campanha x dia (Insights `level=campaign`, `time_increment=1`, até ontem, padrão 7 dias, máx. 62) das contas ligadas a cliente. Mapeamento: resultado = conversa iniciada, senão lead; status e orçamento vêm de `/campaigns`. Alcance e frequência (não somam) ficam para a próxima etapa. CSV do Meta segue como reserva.
- **TikTok:** importação de CSV por cliente e plataforma. O sistema lê só as colunas do template. Métrica ausente no CSV aparece como "não veio no CSV", nunca como zero.
- **Custo por seguidor:** calculado (investimento / seguidores), nunca lido.
- Linhas diárias ficam 60 dias (tabela `relatorios_metricas_dia`), apagadas por cron.

## Tabelas (todas com RLS `so_andre`)
- `relatorios_contas`: cliente, plataforma, id/nome da conta, BM ou login, ativa.
- `relatorios_templates`: plataforma, nome, métricas ordenadas (jsonb).
- `relatorios_template_uso`: cliente, plataforma, template.
- `relatorios_metricas_dia`: cliente, plataforma, campanha, data, métricas jsonb.
- `relatorios_semana`: cliente, período, descrição, ações urgentes (jsonb), ajustes (jsonb), texto original da IA.
- `relatorios_fila`: cliente, agência, plataforma(s), nome do arquivo, conteúdo da nota, status (`pendente`, `gravando`, `gravado`, `ja_existia`, `erro`), lease até, tentativas, erro, criado em. Limpeza: 24 h depois de gravado, 7 dias para qualquer outro estado.
- Ocultos (clientes e agências) ficam por usuário, em `relatorios_ocultos`.

## Geração
- Por regras, no formato exato do prompt do André e dos 4 modelos. Um bloco por campanha em cada plataforma; nada soma entre campanhas. Só o resumo consolidado soma o somável e recalcula taxas.
- Métricas e ordem vêm sempre do template do cliente. "Parcela de impressões" no fim.
- Comparativo: período anterior equivalente, semana anterior, mês anterior ou datas escolhidas.
- **Ajustar números:** o valor corrigido substitui o original e recalcula tudo que depende dele (custo por conversão, taxa, consolidado, variações). O relatório final mostra só o número corrigido.
- Conversões por ação: opção por cliente de quais ações contam como resultado.
- "Gerar" só libera com a descrição preenchida em todos os clientes visíveis com conta ligada (filtro de agência respeitado, ocultos fora).
- Relatório gerado vive 24 h no sistema.

## IA (Anthropic API, só texto da semana)
- "Melhorar tudo com IA" dentro do modal "Semana de cada cliente": uma chamada por cliente, nenhum número alterado. Resultado em antes/depois com "Aprovar mudança" e "Manter anterior" por cliente, mais aprovar ou manter todas.
- Número na resposta que não exista no original é rejeitado (trava contra invenção, exceto os ajustes do André).
- "Pedir ajuste" por relatório gerado. Chave só em secret da edge function. Custo estimado de US$ 11/mês para 260 relatórios (confirmar preço na hora).

## Gravação no Obsidian (agente local)
O navegador só enfileira, então funciona em Safari, Firefox e celular.
- `tools/vault-agent/vault-agent.mjs` (Node, sem dependências), um por máquina.
- Reivindica item com lease de 10 min (`update ... where status='pendente' or lease vencido`), grava em arquivo temporário e renomeia, nunca sobrescreve, confere relendo o arquivo. Se a nota do dia já existe, marca `ja_existia`. Retry idempotente.
- Nota: `AAAA-MM-DD Relatório Plataforma (Cliente).md` em `<vault>/<Agência>/<Cliente>/Relatorios/` conforme o "Prompt Upload de Relatórios no Obsidian" (frontmatter, tabelas por campanha, contexto da semana, relatório enviado em bloco de código, relatorio_anterior). Atualiza a nota central do cliente (Mapa > Relatórios, `atualizado_em`). Pasta do cliente nasce do molde se não existir, com a agência que o sistema conhece.
- Normaliza nomes para NFC ao comparar. Pasta fixa em config.
- `node vault-agent.mjs doctor`: confere caminho, escrita, Node, chave, conexão e fila.
- Windows: tarefa agendada (a cada 1 min) em `C:\Users\Andre\06. Obsidian\Clientes`. Config em `%USERPROFILE%\.gestao\vault-agent.json`.
- Mac: `install-mac.sh` cria launchd (a cada 60 s). Config em `~/.gestao/vault-agent.json`. Dados do Mac: vault `/Users/andrelopes/Documents/Cofre de clientes`, Node v26.13.1, arm64, iCloud ligado em Mesa e Documentos, nomes em NFC, escrita ok.
- Se os dois agentes rodarem, o lease garante que só um grava cada item.

## Telas (conforme protótipo aprovado)
Filtro de agência, busca, Ocultar (clientes e agências, seleção em massa), Métricas (templates por plataforma, aplicar a clientes), Configurações do cliente (seletor de contas, Desligar conta no topo), seletor de datas com atalhos e "Compara com", botões Gerar / Gravar no Obsidian / Preencher semana acima da lista, modal "Semana de cada cliente", subaba Gravações (cliente, plataformas, agência, status Gravado, Erro na gravação, Já existia, Copiar, Tentar de novo).

## Testes
- Unitários (vitest): soma e recálculo de taxas, ajuste de número, ordem do template, comparativos, NFC, formato do relatório contra os 4 modelos.
- Agente contra uma cópia do vault: criação de pasta, nota nova, já existia, lease vencido, queda no meio da gravação, nome com acento.
- Teste final real com cliente `[TESTE]` nos dois computadores, depois apagar.
- Navegador: Chrome, Safari e Firefox (celular incluso).

## A confirmar antes do plano
1. **Sincronização Windows e Mac:** os dois vaults são o mesmo (Obsidian Sync)? O Mac só tem "plugin ligado, conexão não verificada". Sem isso, uma nota gravada num computador pode não aparecer no outro e a checagem de "já existia" falha. Plano: o `doctor` do Mac grava um arquivo sentinela e o Windows confere.
2. Colunas de Veiculação, Orçamento e Visitas ao perfil (TikTok) existem nos CSVs? Conferir com um CSV real de cada.
3. Corrigir `cofre-sync` e `Regras.md` (apontam para `06. Obsidian Clientes`, o real é `06. Obsidian\Clientes`).
4. Tempo do script com várias contas (estimativa 5 a 15 s por conta) e limite de 30 min por execução.

## Fases
1. Banco, ingest do Google, importação de CSV, geração, ajuste de números, tela.
2. Agente do vault (Windows e Mac), fila e subaba Gravações.
3. IA em massa e "Pedir ajuste".
4. Limpeza: apagar protótipo, rodar teste real com `[TESTE]`.
