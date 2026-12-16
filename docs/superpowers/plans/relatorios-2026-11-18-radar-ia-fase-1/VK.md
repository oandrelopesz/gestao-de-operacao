INICIO: 2026-11-18T00:44:34-03:00 | FIM: 2026-11-18T00:45:40-03:00
ARQUIVOS: src/components/radar/VisaoKanban.tsx
FEITO: VisaoKanban({achados,onStatus}) com 5 colunas (ordem de STATUS) e contagem no cabeçalho.
FEITO: Arrasto via DndContext + useDraggable/useDroppable diretos (PointerSensor distance 6 + KeyboardSensor), DragOverlay; soltar em coluna diferente chama onStatus(id, novoStatus).
FEITO: Card compacto com selo de classe (emoji+rótulo de CLASSES), ID em mono, título e badges de TEMAS; borda esquerda pela classe.
FEITO: Menu "Mover para…" (DropdownMenu, aria-label "Mover RAD-… para outro status") listando os outros status, serve de alternativa mobile/teclado.
FEITO: Container overflow-x-auto com colunas min-w-64; coluna destacada (borda/ring primary) ao arrastar por cima.
CHECK: npx tsc --noEmit -> PASSOU (saída vazia, nenhum erro no projeto inteiro)
NAO FEITO / DUVIDAS: Não usei src/lib/useKanbanDnd.ts: exige campo `ordem` (reordenação dentro da coluna), que Achado não tem; adaptar exigiria hack. Kanban aqui só muda status, sem ordem manual (ordem = a recebida em `achados`). Sem clique para abrir detalhe (assinatura não tem callback).
