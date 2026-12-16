INICIO: 2026-10-27T12:25:08-03:00 | FIM: 2026-10-27T12:25:48-03:00
ARQUIVOS: src/components/DemandaForm.tsx (modificado); docs/superpowers/plans/2026-10-27-demandas-cliente-pelo-titulo.md (marca CT3 `- [ ]` -> `- [r]`); relatorios-2026-10-27-demandas-cliente-pelo-titulo/CT3.md (este relatorio)
FEITO:
- Confirmados os 4 trechos antigos antes de trocar; todos existiam exatamente como no plano.
- Step 1: `import { useRef } from "react"` e `import { clientesNoTitulo } from "@/lib/clienteNoTitulo"` (logo abaixo de clientesDaDemanda).
- Step 2: `clientePeloTitulo = useRef(!initialValues?.cliente_id && !initialValues?.pessoal)` logo depois do useForm.
- Step 3: campo titulo com onChange que recalcula cliente_id/clientes_extras enquanto clientePeloTitulo.current for true.
- Step 4: onEscolher do ClientePicker seta clientePeloTitulo.current = false antes do field.onChange.
- Commit do Step 6 NAO feito, conforme instrucao.
CHECK: `npx tsc --noEmit -p . && npm test` -> PASSOU
  tsc: exit 0, 0 linhas `error TS`
  npm test: exit 0, `ℹ fail 0`, `ℹ cancelled 0`, `ℹ skipped 0`
NAO FEITO / DUVIDAS:
- Nao fiz commit (Step 6) nem push/deploy; fica para o fim da rodada.
- Ordem do import useRef ficou logo depois do zodResolver (nao no topo absoluto); funcional, so cosmetico.
- Saidas do tsc e do npm test foram gravadas em arquivos na pasta TEMP do sistema (fora do repo), para resumir a saida. Nao foram apagadas.
- Nao testei a tela no navegador; a verificacao foi tipos + suite de testes, como pedido.
