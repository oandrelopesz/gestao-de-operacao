# Saldo real do Google Ads

Script do Google Ads (nível MCC) que lê o saldo das contas gerenciadas e envia ao sistema (`saldo-real`). Só lê; não altera nada no Google Ads.

## O que o script CONSEGUE e NÃO consegue ler

A API e os scripts do Google Ads só expõem orçamento de conta (`account_budget`) para contas com **faturamento mensal (fatura)**. O próprio time da API respondeu (jun/2025) que o saldo de conta e o orçamento restante não são suportados. Por isso:

| Tipo de conta | O que o script faz |
|---|---|
| Faturamento mensal com orçamento de conta de limite finito | Envia saldo = limite aprovado (ajustado, se houver) menos o gasto servido (`amount_served_micros`). Tipo `orcamento_total`. |
| Faturamento mensal com orçamento ilimitado | Não há saldo. Ignorada. |
| Cartão (pagamento automático) | Sem saldo. Só se o ID estiver em `CONTAS_CARTAO`: envia o estado (conta ativa ou suspensa/cancelada). |
| Pré-paga / pagamentos manuais (Pix, boleto) | **NÃO dá para ler o saldo por API nem por script.** A conta é ignorada. Alternativas: manter recarga/ajuste manual na aba Saldo, ou pedir faturamento mensal ao Google. |

Falha de pagamento do cartão no Google (cobrança recusada) também não aparece na API: o script só enxerga conta suspensa ou cancelada (`desativada`).

Fonte: documentação de Billing da Google Ads API e resposta da equipe da API no grupo adwords-api.

## Instalação (André)

1. Entre no Google Ads na conta de gerente (MCC). Ferramentas > Ações em massa > Scripts > botão +  > Novo script.
2. Apague o conteúdo e cole o arquivo `saldo-google.gs`.
3. No topo, troque `COLE_AQUI_A_CHAVE` pela chave (entregue em separado; está em `%USERPROFILE%\.gestao\saldo-google.env`, nome `SALDO_GOOGLE_KEY`). Não commite o script com a chave.
4. Preencha `CONTAS_CARTAO` com os IDs das contas de cartão (opcional) e, para testar, `SOMENTE_CONTAS` com uma conta.
5. Clique em Autorizar e aceite as permissões.
6. Com `DRY_RUN = true`, clique em Visualizar/Executar e leia o log: cada conta mostra o JSON que seria enviado, ou "ignorada".
7. Mude `DRY_RUN` para `false`, salve e execute uma vez; o log mostra `HTTP 200`.
8. Frequência: em Scripts, clique em "Frequência" e escolha **a cada hora**.

## Contrato do endpoint

`POST https://uajusldnvzgakffofkhl.supabase.co/functions/v1/saldo-real` com cabeçalho `x-saldo-key`.
Corpo: `{conta_id, saldo, moeda, pagamento?, tipo?, lido_em?}`. `pagamento`: ok, pendente, graca, desativada. `tipo`: prepago, cartao, orcamento_total. `lido_em` é aceito e ignorado (vale a hora do servidor).

Respostas: 200 gravado; 401 chave errada; 404 conta Google não cadastrada (precisa existir ativa e ligada a um cliente em Relatórios > contas, com `conta_id` com ou sem traços); 400 corpo inválido.
A chave é uma só (secret `SALDO_GOOGLE_KEY` na função). Para trocar: gerar outra, `supabase secrets set` e colar no script.

## Quando a leitura vale

A aba Saldo usa a leitura real por até 2 h. Com o script de hora em hora há folga; se parar, a conta volta à estimativa.
