INICIO: 2026-10-27T12:25:08-03:00 | FIM: 2026-10-27T12:25:55-03:00
ARQUIVOS: src/routes/_authenticated/index.tsx, relatorios-2026-10-27-demandas-cliente-pelo-titulo/CT2.md, docs/superpowers/plans/2026-10-27-demandas-cliente-pelo-titulo.md (marca [r])
FEITO: Step 1: import { clientesNoTitulo } from "@/lib/clienteNoTitulo" logo abaixo do import de clientesDaDemanda (trecho antigo conferido antes da troca).
FEITO: Step 2: em handleQuickAdd, ids = clientesNoTitulo(titulo, clientes); cliente_id = ids[0] ?? null; clientes_extras = ids.slice(1); select("*, clientes(nome, agencia)").
FEITO: Comentarios do plano copiados no trecho (duas linhas explicando a atribuicao e o join).
FEITO: Step 3 rodado. Nenhum commit (Step 4 fica para o fim da rodada). Nenhum outro arquivo tocado.
CHECK: npx tsc --noEmit -p . && npm test -> PASSOU
  tsc: exit 0, 0 linhas "error TS"
  npm test: tests 825 | pass 825 | fail 0
NAO FEITO / DUVIDAS: Commit do Step 4 ficou para o fim da rodada, conforme pedido. Nao foi verificado o comportamento no navegador (so tipos e testes). Os valores de clientes (tipo { id, nome, agencia }[]) batem com ClienteNome, entao nao houve ajuste.
