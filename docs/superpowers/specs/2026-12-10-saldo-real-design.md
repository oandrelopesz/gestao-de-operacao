# Saldo real em tempo real (Meta, Google, TikTok)

Data: 10/12/2026. Origem: decisão `2026-11-26-saldo-real-e-novas-plataformas` do cofre. Status: spec para revisão.

## Objetivo
Trocar a estimativa por recargas manuais por leitura real do saldo nas plataformas, com aviso no sistema e no WhatsApp (grupo ALERTA DE SALDO) para saldo baixo, saldo esgotado e falha de pagamento. A recarga manual e o ajuste continuam como reserva para contas sem leitura.

## Decisões já tomadas (André, 10/12/2026)
- Leitura real manda; recarga e ajuste viram reserva (nada é apagado).
- Google entra por script do Google Ads que envia o saldo ao sistema (não pela API, não por e-mail).
- TikTok é a fase 3: usa o mesmo contrato, só entra após aprovação do perfil de dev e confirmação do endpoint.
- Abordagem A: tabela de leituras + função `saldo-real`; a view prefere a leitura.
- ChatGPT Ads e as novas plataformas de Relatórios (Shopee, Mercado Livre, Kwai, Taboola, Outbrain) ficam fora desta spec.

## Dados
- Nova tabela `saldo_leituras`, uma linha por conta de `relatorios_contas` (já liga cliente, plataforma e `conta_id`; no máximo uma conta por cliente e plataforma):
  - `conta` (FK `relatorios_contas.id`, único), `tipo` (`prepago` | `cartao` | `orcamento_total`), `saldo` (numérico, nulo no cartão), `moeda`, `pagamento` (`ok` | `pendente` | `graca` | `desativada`), `lido_em`, `erro`.
  - RLS `so_andre`; a função grava com service role.
- `saldo_ads_view` ganha no fim `origem` (`real` | `estimado`) e `lido_em`. Usa a leitura se `lido_em` tem menos de 2 h; senão cai no cálculo por recarga. Dias restantes seguem a regra atual. Status novos: `pagamento` (prioridade sobre os de saldo) e `leitura_velha`.
- Sem tabela de histórico por hora (adiar até pedirem gráfico).
- `alertas_saldo_enviados` ganha tipo (`baixo` | `esgotado` | `pagamento`) e chave de ciclo por tipo.

## Leitura por plataforma
- **Meta (fase 1):** função `saldo-real`, pg_cron a cada 10 min. Reusa os secrets por BM de `relatorios-meta`. Lê `account_status`, `balance`, `spend_cap`, `amount_spent`, `is_prepay_account`. Pré-pago e orçamento total: saldo = `spend_cap − amount_spent`. Cartão: sem saldo, só `account_status` (3 = pendente, 9 = graça, 2 = desativada). `funding_source_details` é negado em todas as contas (erro 10), por isso a fórmula acima.
- **Google (fase 2):** o script envia POST a `saldo-real` a cada hora com `conta_id`, saldo e moeda; chave por conta em secret guardado em `~/.gestao/`. A função só grava para conta já existente em `relatorios_contas`.
- **TikTok (fase 3):** adaptador novo, mesmo endpoint/tabela, depois da aprovação.
- Erro numa conta grava `erro` na linha dela e não interrompe as outras. Token nunca aparece em resposta ou log.

## Alertas
- `alertas_saldo_pendentes()` ganha tipos novos; n8n e grupo ALERTA DE SALDO continuam.
- **Baixo** (menos de R$ 200, moeda convertida pela cotação): todo dia às 09:00 até o saldo subir.
- **Esgotado:** uma vez, quando a leitura zera.
- **Pagamento** (Meta status 3, 9 ou 2): uma vez na hora e de novo a cada 24 h enquanto durar (chave de ciclo = dia).
- Conta no cartão: só alerta de pagamento. Orçamento total: baixo e esgotado valem igual.
- Esgotado e pagamento exigem varredura mais frequente: o workflow roda a cada 15 min para esses dois; "baixo" continua às 09:00.
- Mensagem reaproveita o formato atual (título com plataforma); a linha do saldo diz "Saldo real (lido há X min)".

## Tela
- Aba Saldo: selo "Real · há 4 min" ou "Estimado" por linha; selo vermelho "Pagamento pendente". Sino e barra global leem a mesma view. Recarga e ajuste só aparecem para contas estimadas.

## Erros e testes
- Leitura com mais de 2 h: `leitura_velha`, volta à estimativa; sem recarga nenhuma, fica sem saldo e sem alerta, com selo de aviso.
- **Passo 1 do plano (bloqueante):** conferir `spend_cap − amount_spent` contra o Gerenciador em 2 ou 3 contas pré-pagas. Se não bater, a fase 1 é redesenhada antes de qualquer código. A Meta é só lida; o André confere os números por print.
- Testes SQL em `supabase/tests/saldo_real.sql` (blocos `DO ... RAISE EXCEPTION`): view prefere leitura nova, ignora a velha, alerta não repete no ciclo. Teste da função com fetch simulado e uma execução real só de leitura.
- Teste de WhatsApp só para o contato do André, nunca para grupo de cliente.

## Fases
1. Meta (validação da fórmula, tabela, função, view, alertas, tela).
2. Google (script e chaves).
3. TikTok (após aprovação).
Cada fase entra em produção sozinha.
