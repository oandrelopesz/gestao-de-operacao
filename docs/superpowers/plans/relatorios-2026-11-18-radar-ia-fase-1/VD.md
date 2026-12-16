INICIO: 2026-11-18T00:44:00-03:00 | FIM: 2026-11-18T00:50:00-03:00
ARQUIVOS: src/components/radar/VisaoDia.tsx
FEITO:
- VisaoDia criado: cabeçalho "Dia, dd/mm/aaaa · DIA-... · Revisão Rx", botões Dia anterior/Próximo dia (somarDias) e atalhos j/k ignorados em input/textarea/select/contenteditable.
- Chips por classe, por tema e "x/20 do teto"; aviso "Cobertura parcial" se total < 4; Abertura e "Ficaram de fora" em Accordion; cards filtrados por bateFiltro com linha "n achados ocultos pelo filtro · mostrar" (estado local, reseta ao mudar o dia).
- Linha do tempo com soHoraSP e rótulo por tipo, encerramento_texto no fim; botão "Ver como no WhatsApp" com bloco pre-wrap e "Copiar" (clipboard + toast).
- Estados: skeleton, sem dia (08h / "Sem edição neste dia" + botão para dia anterior com conteúdo), filtro sem resultado + "Limpar filtros", erro + "Tentar de novo".
- Alertas novos: ids vistos na primeira carga do dia em ref (reset ao trocar o dia); destaque no card e aviso "1 alerta novo"/"n alertas novos". Texto do bot só via TextoWhatsapp/pre, sem HTML.
CHECK: npx tsc --noEmit -> PASSOU (No errors found)
NAO FEITO / DUVIDAS: nada. Nota: "dia" sem linha em radar_dias mas com achados é tratado como dia existente (sem chips de resumo). Dia com linha em radar_dias só inicializa o conjunto de "vistos" quando dia != null.
