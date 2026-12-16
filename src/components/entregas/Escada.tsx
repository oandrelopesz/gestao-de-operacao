import { useEffect, useState } from "react";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { Copy, Download, FileText, GripVertical, Mic, Package, Play, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSensoresArrastar } from "@/lib/arrastar";
import { baixarComReserva } from "@/lib/r2";
import { apagarPasso, baixarPasso, baixarTudo, cancelarPassos, copiarTexto, reordenarPassos, salvarTextoPasso, type Entrega } from "@/lib/entregas";
import { estadoDoPasso, podeCancelar, podeEditar, type PassoDb } from "@/lib/entregasRegras";
import { cn } from "@/lib/utils";

const msg = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado.");
const mb = (n: number) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`);
const btn = "max-lg:h-10 max-lg:w-10";

function PassoLinha({ p, onMudou }: { p: PassoDb; onMudou: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: p.id, disabled: estadoDoPasso(p) === "enviando" });
  const estado = estadoDoPasso(p), editavel = podeEditar(p);
  const [texto, setTexto] = useState(p.texto ?? "");
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => setTexto(p.texto ?? ""), [p.texto]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const tentar = async (fn: () => Promise<unknown>) => { try { await fn(); } catch (e) { toast.error(msg(e)); } };
  const salvar = () => { if (editavel && texto !== (p.texto ?? "")) void tentar(async () => { await salvarTextoPasso(p.id, texto); onMudou(); }); };
  const ouvir = () => tentar(async () => { setUrl(URL.createObjectURL(await baixarComReserva("entregas", p.anexo!.chave.slice("entregas/".length)))); });
  const Icone = p.tipo === "texto" ? FileText : p.tipo === "audio" ? Mic : Package;
  const selo = estado === "agendado" ? "Agendado" : estado === "enviando" ? "Enviando" : estado === "falhou" ? `Falhou: ${p.sugestao?.erro ?? "erro desconhecido"}` : null;

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex items-start gap-1 rounded-lg border p-2 max-lg:flex-wrap", isDragging && "relative z-10 bg-background shadow-md")}>
      <button type="button" className="mt-1 flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground hover:text-foreground active:cursor-grabbing max-lg:h-10"
        title="Arrastar para mudar a ordem" aria-label="Arrastar para mudar a ordem" {...attributes} {...listeners}><GripVertical className="h-4 w-4" /></button>
      <Icone size={16} className="mt-3 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 space-y-2">
        {p.tipo === "texto" ? (
          <Textarea rows={1} className="min-h-10 resize-y field-sizing-content" aria-label="Texto do passo" value={texto} readOnly={!editavel}
            onChange={(e) => setTexto(e.target.value)} onBlur={salvar} />
        ) : (
          <>
            <p className="break-all pt-2 text-sm">{p.anexo!.nome} <span className="text-xs text-muted-foreground">{mb(p.anexo!.tamanho)}</span></p>
            {p.tipo === "audio" && (url
              ? <audio controls src={url} className="w-full max-w-full" />
              : <Button variant="outline" size="sm" className="max-lg:h-10" onClick={() => void ouvir()}><Play size={14} /> Ouvir</Button>)}
            <Input value={texto} readOnly={!editavel} placeholder="Legenda" aria-label="Legenda" className="max-lg:h-10"
              onChange={(e) => setTexto(e.target.value)} onBlur={salvar} />
          </>
        )}
        {selo && <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-medium break-words", estado === "falhou" ? "bg-destructive/15 text-destructive" : "bg-blue-500/15 text-blue-600 dark:text-blue-400")}>{selo}</span>}
      </div>
      <div className="flex shrink-0 gap-1 max-lg:w-full max-lg:justify-end">
        {p.tipo === "texto" && <Button variant="ghost" size="icon" className={btn} aria-label="Copiar" onClick={() => void tentar(async () => { await copiarTexto(texto); toast.success("Copiado."); })}><Copy size={16} /></Button>}
        <Button variant="ghost" size="icon" className={btn} aria-label="Baixar" onClick={() => void tentar(() => baixarPasso(p))}><Download size={16} /></Button>
        {podeCancelar(p) && <Button variant="outline" size="sm" className="max-lg:h-10" onClick={() => void tentar(async () => { await cancelarPassos([p.id]); onMudou(); })}><X size={14} /> Cancelar envio</Button>}
        {estado !== "enviando" && <Button variant="ghost" size="icon" className={btn} aria-label="Apagar passo" disabled={estado === "agendado"}
          onClick={() => void tentar(async () => { await apagarPasso(p); onMudou(); })}><Trash2 size={16} /></Button>}
      </div>
    </li>
  );
}

export function Escada({ entrega, onMudou }: { entrega: Entrega; onMudou: () => void }) {
  const [passos, setPassos] = useState(entrega.passos);
  useEffect(() => setPassos(entrega.passos), [entrega.passos]);
  const sensors = useSensoresArrastar(6, sortableKeyboardCoordinates);

  const soltar = async (e: DragEndEvent) => {
    const de = passos.findIndex((p) => p.id === e.active.id), para = e.over ? passos.findIndex((p) => p.id === e.over!.id) : -1;
    if (de < 0 || para < 0 || de === para) return;
    const novos = arrayMove(passos, de, para);
    setPassos(novos);
    try { await reordenarPassos(entrega.id, novos.map((p) => p.id)); } catch (err) { toast.error(msg(err)); setPassos(entrega.passos); }
    onMudou();
  };

  if (!passos.length) return <p className="text-sm text-muted-foreground">Nenhum passo ainda.</p>;
  return (
    <div className="space-y-2">
      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]} onDragEnd={soltar}>
        <SortableContext items={passos.map((p) => p.id)} strategy={verticalListSortingStrategy}>
          <ul className="space-y-2">{passos.map((p) => <PassoLinha key={p.id} p={p} onMudou={onMudou} />)}</ul>
        </SortableContext>
      </DndContext>
      {passos.some((p) => p.anexo) && (
        <Button variant="outline" size="sm" className="max-lg:h-10" onClick={() => void baixarTudo(entrega).catch((e) => toast.error(msg(e)))}><Download size={14} /> Baixar tudo (.zip)</Button>
      )}
    </div>
  );
}
