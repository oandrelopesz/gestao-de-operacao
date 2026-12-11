import { useEffect, useId, useMemo, useState } from "react";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { useSensoresArrastar } from "@/lib/arrastar";
import { toast } from "sonner";
import { Bookmark, BookmarkCheck, CalendarDays, Check, GripVertical, Link2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { mesmoPasso, novoPasso, ordenar, ordenarPorPrazo, prazoDeTexto, prazoTexto, sugestoes, type Parte, type Passo } from "@/lib/checklist";
import { salvarPassoPadrao, type PassoPadrao } from "@/lib/checklistApi";

/* Campo do passo com a lista dos passos padrão: abre vazio com todos e afunila conforme digita (busca tolerante). */
function CampoPasso({ passo, padroes, onMudar }: { passo: Passo; padroes: PassoPadrao[]; onMudar: (m: Partial<Passo>) => void }) {
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const id = useId();
  const { itens, mensagem } = useMemo(() => sugestoes(padroes, passo.parte, passo.texto), [padroes, passo.parte, passo.texto]);
  const mostrar = aberto && itens.length > 0;
  const escolher = (p: PassoPadrao | undefined) => { if (p) onMudar({ texto: p.texto, drive: p.drive }); setAberto(false); };
  return (
    <div className="relative flex-1">
      <Textarea rows={1} className="min-h-10 resize-y field-sizing-content" placeholder="Digite ou escolha um passo padrão" aria-label="Passo"
        role="combobox" aria-expanded={mostrar} aria-controls={id} aria-autocomplete="list"
        aria-activedescendant={mostrar ? `${id}-${ativo}` : undefined}
        value={passo.texto}
        onFocus={() => { if (!passo.texto.trim()) { setAberto(true); setAtivo(0); } }}
        onBlur={() => setAberto(false)}
        onChange={(e) => { onMudar({ texto: e.target.value }); setAberto(true); setAtivo(0); }}
        onKeyDown={(e) => {
          if (!mostrar) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setAtivo((a) => (a + 1) % itens.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((a) => (a - 1 + itens.length) % itens.length); }
          else if (e.key === "Enter") { e.preventDefault(); escolher(itens[ativo] ?? itens[0]); }
          else if (e.key === "Escape") setAberto(false);
        }} />
      {mostrar && (
        <div id={id} role="listbox" aria-label="Passos padrão"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md">
          {mensagem && <p className="px-2 py-1 text-xs text-muted-foreground">{mensagem}</p>}
          {itens.map((p, i) => (
            <div key={p.id} id={`${id}-${i}`} role="option" aria-selected={i === ativo}
              className={cn("cursor-pointer rounded-md px-2 py-1.5 text-sm", i === ativo && "bg-accent text-accent-foreground")}
              onMouseDown={(e) => { e.preventDefault(); escolher(p); }} onMouseEnter={() => setAtivo(i)}>
              {p.texto}{p.drive && <Link2 className="ml-1 inline h-3 w-3 text-muted-foreground" aria-label="com link do Drive" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* Prazo sem ano: digita dd/mm (a barra entra sozinha); o ano é inferido ao gravar. */
function PrazoCampo({ prazo, desligado, onMudar }: { prazo: string | null; desligado: boolean; onMudar: (iso: string | null) => void }) {
  const [txt, setTxt] = useState(prazoTexto(prazo));
  const [invalido, setInvalido] = useState(false);
  useEffect(() => { setTxt(prazoTexto(prazo)); setInvalido(false); }, [prazo]);
  return (
    <Input inputMode="numeric" placeholder="dd/mm" maxLength={5} className={cn("h-10 w-24 text-center", invalido && "border-destructive")} aria-label="Prazo" aria-invalid={invalido}
      disabled={desligado} value={txt}
      onChange={(e) => {
        const d = e.target.value.replace(/\D/g, "").slice(0, 4);
        setTxt(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d);
        if (!d) { setInvalido(false); onMudar(null); return; }
        if (d.length < 4) { setInvalido(false); return; }
        const iso = prazoDeTexto(`${d.slice(0, 2)}/${d.slice(2)}`);
        setInvalido(!iso);
        if (iso) onMudar(iso);
      }}
      onBlur={() => { setTxt(prazoTexto(prazo)); setInvalido(false); }} />
  );
}

/* Cartão arrastável pela alça à esquerda. */
function CartaoPasso({ id, className, children }: { id: string; className?: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex items-start gap-1 rounded-lg border p-2", className, isDragging && "relative z-10 bg-background shadow-md")}>
      <button type="button" className="mt-1 flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground hover:text-foreground active:cursor-grabbing"
        title="Arrastar para mudar a ordem" aria-label="Arrastar para mudar a ordem" {...attributes} {...listeners}>
        <GripVertical className="h-4 w-4" />
      </button>
      <div className="min-w-0 flex-1 space-y-2">{children}</div>
    </div>
  );
}

/* Passos de uma seção (nossa ou do cliente). Modo "template": sem prazo, sem concluir e sem campo de link (só o liga/desliga do Drive). */
export function EditorPassos({ titulo, parte, passos, onMudar, padroes, onPadroesMudou, modo = "checklist" }: {
  titulo: string; parte: Parte; passos: Passo[]; onMudar: (p: Passo[]) => void;
  padroes: PassoPadrao[]; onPadroesMudou: () => void; modo?: "checklist" | "template";
}) {
  // Concluídos sempre no topo (a mesma ordem da mensagem); arrastar reordena o resto.
  const daParte = ordenar(passos.filter((p) => p.parte === parte));
  const sensors = useSensoresArrastar(4, sortableKeyboardCoordinates);
  // Mudou a data (ou o "sem data"): o passo se realoca sozinho na ordem de entrega. Arrastar continua valendo até a próxima mudança de data.
  const mudar = (id: string, m: Partial<Passo>) => {
    const novos = passos.map((p) => (p.id === id ? { ...p, ...m } : p));
    onMudar("prazo" in m || "semData" in m ? ordenarPorPrazo(novos, parte) : novos);
  };
  const ehPadrao = (p: Passo) => padroes.some((x) => x.parte === p.parte && mesmoPasso(x.texto, p.texto));
  const guardar = async (p: Passo) => {
    try { await salvarPassoPadrao({ parte: p.parte, texto: p.texto, drive: p.drive }); toast.success("Salvo nos passos padrão"); onPadroesMudou(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
  };
  const soltar = (e: DragEndEvent) => {
    const de = daParte.findIndex((p) => p.id === e.active.id), para = e.over ? daParte.findIndex((p) => p.id === e.over!.id) : -1;
    if (de < 0 || para < 0 || de === para) return;
    onMudar([...passos.filter((p) => p.parte !== parte), ...ordenar(arrayMove(daParte, de, para))]);
  };
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">{titulo}</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]} onDragEnd={soltar}>
      <SortableContext items={daParte.map((p) => p.id)} strategy={verticalListSortingStrategy}>
      <div className="space-y-2">
      {daParte.map((p) => (
        <CartaoPasso key={p.id} id={p.id} className={cn(p.concluido && "border-emerald-500/40 bg-emerald-500/5")}>
          <div className="flex flex-col gap-2">
            <CampoPasso passo={p} padroes={padroes} onMudar={(m) => mudar(p.id, m)} />
            <div className="flex flex-wrap items-center gap-1">
              {modo === "checklist" && (
                <>
                  {p.semData
                    ? <Input className="h-10 min-w-[10rem] flex-1" aria-label="Texto do prazo" placeholder="O que mostrar no prazo (ex.: depende do cliente)" disabled={p.concluido}
                        value={p.prazoLivre ?? ""} onChange={(e) => mudar(p.id, { prazoLivre: e.target.value })} />
                    : <PrazoCampo prazo={p.prazo} desligado={p.concluido} onMudar={(prazo) => mudar(p.id, { prazo })} />}
                  <Button type="button" size="icon" variant={p.semData ? "ghost" : "secondary"} className="h-10 w-10" aria-pressed={!p.semData} disabled={p.concluido}
                    title={p.semData ? "Prazo com data: ligar" : "Prazo com data: desligar (escrever um texto no lugar)"} aria-label="Trocar data por texto"
                    onClick={() => mudar(p.id, { semData: !p.semData })}>
                    <CalendarDays className={cn("h-4 w-4", !p.semData && "text-primary")} />
                  </Button>
                  <Button type="button" size="sm" variant={p.concluido ? "default" : "outline"} aria-pressed={p.concluido}
                    className={cn("h-10 gap-1", p.concluido && "bg-emerald-600 text-white hover:bg-emerald-600/90")}
                    onClick={() => mudar(p.id, { concluido: !p.concluido })}>
                    <Check className="h-4 w-4" />{p.concluido ? "Concluído" : "Concluir"}
                  </Button>
                </>
              )}
              <Button type="button" size="icon" variant={p.drive ? "secondary" : "ghost"} className="h-10 w-10" aria-pressed={p.drive}
                title={p.drive ? "Tirar link do Drive" : "Pôr link do Drive"} aria-label="Link do Drive" onClick={() => mudar(p.id, { drive: !p.drive })}>
                <Link2 className={cn("h-4 w-4", p.drive && "text-primary")} />
              </Button>
              {ehPadrao(p) ? (
                <span className="flex h-10 w-10 items-center justify-center text-primary" title="Já é um passo padrão" aria-label="Já é um passo padrão"><BookmarkCheck className="h-4 w-4" /></span>
              ) : (
                <Button type="button" size="icon" variant="ghost" className="h-10 w-10" title="Salvar como passo padrão" aria-label="Salvar como passo padrão"
                  disabled={!p.texto.trim()} onClick={() => void guardar(p)}><Bookmark className="h-4 w-4" /></Button>
              )}
              <Button type="button" size="icon" variant="ghost" className="h-10 w-10 text-destructive" aria-label="Remover passo" onClick={() => onMudar(passos.filter((x) => x.id !== p.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>
          {modo === "checklist" && p.drive && !p.concluido && (
            <Input placeholder="Cole o link do Google Drive" aria-label="Link do Drive" inputMode="url"
              value={p.link} onChange={(e) => mudar(p.id, { link: e.target.value })} />
          )}
        </CartaoPasso>
      ))}
      </div>
      </SortableContext>
      </DndContext>
      <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => onMudar([...passos, novoPasso(parte)])}>
        <Plus className="h-4 w-4" />Adicionar passo
      </Button>
    </div>
  );
}
