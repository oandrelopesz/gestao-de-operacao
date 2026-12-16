INICIO: não capturado no começo da tarefa (primeira leitura de relógio feita ao final) | FIM: 2026-11-18T03:45:16Z
ARQUIVOS: src/components/radar/VisaoCalendario.tsx (criado); docs/superpowers/plans/relatorios-2026-11-18-radar-ia-fase-1/VCal.md (este relatório); docs/superpowers/plans/2026-11-18-radar-ia-fase-1.md (só a marca da linha VCal para [r])
FEITO:
- Criado VisaoCalendario({ filtros, onChange }) conforme o contrato C-UI: mês a partir de filtros.dia ou hojeSP(), setas "Mês anterior"/"Próximo mês", título pt-BR com inicial maiúscula.
- Grade seg a dom, cada dia é um button com número, contagem e um ponto por classe presente (CLASSES.ponto, title e aria-label "n Rótulo"); hoje com ring; clique chama onChange({ ...filtros, dia, de: undefined, ate: undefined, view: "dia" }).
- Dados: useAchadosRadar com dia undefined, de primeiro dia do mês, ate último dia (calculados em string AAAA-MM-DD e Date.UTC); linha do tempo com useAchadosRadar de somarDias(hoje, -13) até hoje, só dias com achados, rotuloDia + contagem por classe com emoji, clique abre o dia.
- Estados: "Carregando…" durante a carga; erro com mensagem e "Tentar de novo" (refetch) em cada bloco; células de 44 px e pontos de 6 px para caber em 375 px sem rolagem horizontal.
CHECK: npx tsc --noEmit -> PASSOU (saída vazia, zero erros no projeto inteiro; grep por "VisaoCalendario" sem resultado). tsconfig inclui src/**/*.tsx.
NAO FEITO / DUVIDAS:
- Não rodei a tela no navegador: a validação de 375 px foi só por leitura do layout (grade de 7 colunas com células compactas e flex-wrap nos pontos). Vale conferir visualmente.
- Dúvida: a linha do tempo recebe os filtros do usuário (classe, tema etc.) além do período fixo de 14 dias; o plano dizia só de/ate. Escolhi manter os filtros para ficar igual à grade. Se o André quiser a linha sem filtro, é tirar o spread de filtros nessa chamada.
- Dúvida: a grade também aplica os filtros ativos (mesmo critério da grade). Mesma observação.
- Ordem da linha do tempo: do dia mais recente para o mais antigo.
- Skeleton: usei texto "Carregando…" em vez de componente de skeleton, para não depender de componente extra.
- Sem testes unitários: é componente de interface e o plano pede só o tsc.
- O plano marca a linha VCal como [r] (aguardando revisão); não marquei [x].
