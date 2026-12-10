import { useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Bookmark, BookmarkCheck, Check, Link2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { mesmoPasso, novoPasso, sugestoes, type Parte, type Passo } from "@/lib/checklist";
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
      <Textarea rows={1} className="min-h-10 resize-y" placeholder="Digite ou escolha um passo padrão" aria-label="Passo"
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

/* Passos de uma seção (nossa ou do cliente). Modo "template": sem prazo, sem concluir e sem campo de link (só o liga/desliga do Drive). */
export function EditorPassos({ titulo, parte, passos, onMudar, padroes, onPadroesMudou, modo = "checklist" }: {
  titulo: string; parte: Parte; passos: Passo[]; onMudar: (p: Passo[]) => void;
  padroes: PassoPadrao[]; onPadroesMudou: () => void; modo?: "checklist" | "template";
}) {
  const daParte = passos.filter((p) => p.parte === parte);
  const mudar = (id: string, m: Partial<Passo>) => onMudar(passos.map((p) => (p.id === id ? { ...p, ...m } : p)));
  const ehPadrao = (p: Passo) => padroes.some((x) => x.parte === p.parte && mesmoPasso(x.texto, p.texto));
  const guardar = async (p: Passo) => {
    try { await salvarPassoPadrao({ parte: p.parte, texto: p.texto, drive: p.drive }); toast.success("Salvo nos passos padrão"); onPadroesMudou(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
  };
  const mover = (i: number, delta: -1 | 1) => {
    const j = i + delta;
    if (j < 0 || j >= daParte.length) return;
    const a = passos.indexOf(daParte[i]), b = passos.indexOf(daParte[j]);
    const n = [...passos];
    [n[a], n[b]] = [n[b], n[a]];
    onMudar(n);
  };
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">{titulo}</p>
      {daParte.map((p, i) => (
        <div key={p.id} className={cn("space-y-2 rounded-lg border p-2", p.concluido && "border-emerald-500/40 bg-emerald-500/5")}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <CampoPasso passo={p} padroes={padroes} onMudar={(m) => mudar(p.id, m)} />
            <div className="flex flex-wrap items-center gap-1">
              {modo === "checklist" && (
                <>
                  <Input type="date" className="h-10 w-[9.5rem]" aria-label="Prazo" disabled={p.concluido}
                    value={p.prazo ?? ""} onChange={(e) => mudar(p.id, { prazo: e.target.value || null })} />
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
              <Button type="button" size="icon" variant="ghost" className="h-10 w-10" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
              <Button type="button" size="icon" variant="ghost" className="h-10 w-10" aria-label="Descer" disabled={i === daParte.length - 1} onClick={() => mover(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
              <Button type="button" size="icon" variant="ghost" className="h-10 w-10 text-destructive" aria-label="Remover passo" onClick={() => onMudar(passos.filter((x) => x.id !== p.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>
          {modo === "checklist" && p.drive && !p.concluido && (
            <Input placeholder="Cole o link do Google Drive" aria-label="Link do Drive" inputMode="url"
              value={p.link} onChange={(e) => mudar(p.id, { link: e.target.value })} />
          )}
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => onMudar([...passos, novoPasso(parte)])}>
        <Plus className="h-4 w-4" />Adicionar passo
      </Button>
    </div>
  );
}
