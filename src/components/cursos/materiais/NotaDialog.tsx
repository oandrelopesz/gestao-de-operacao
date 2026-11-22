import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { salvarNota } from "@/lib/cursoMateriais";
import type { Material } from "@/lib/cursoMateriaisArvore";
import { textoDoDoc, textoParaDoc, type NoDoc } from "@/lib/notasDoc";

// O editor (TipTap) é pesado: só carrega ao abrir uma nota
const EditorNota = lazy(() => import("@/components/notas/EditorNota").then((m) => ({ default: m.EditorNota })));

interface Props {
  aberto: { nota: Material | null; parentId: string | null } | null;
  cursoId: string;
  materiais: Material[];
  onClose: () => void;
}

export function NotaDialog({ aberto, cursoId, materiais, onClose }: Props) {
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);
  const atual = useRef<{ doc: NoDoc; texto: string } | null>(null);

  useEffect(() => {
    if (!aberto) return;
    setNome(aberto.nota?.nome ?? "");
    atual.current = aberto.nota?.doc ? { doc: aberto.nota.doc, texto: aberto.nota.conteudo ?? "" } : null;
  }, [aberto]);

  const salvar = async () => {
    if (!aberto) return;
    if (!nome.trim()) { toast.error("Dê um nome para a nota."); return; }
    const corpo = atual.current ?? { doc: aberto.nota?.doc ?? textoParaDoc(""), texto: aberto.nota?.conteudo ?? "" };
    setSalvando(true);
    try {
      await salvarNota({
        cursoId, parentId: aberto.parentId, id: aberto.nota?.id, nome, doc: corpo.doc,
        conteudo: textoDoDoc(corpo.doc), docAnterior: aberto.nota?.doc ?? null, materiais,
      });
      onClose();
    } catch {
      toast.error("Não consegui salvar a nota.");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={!!aberto} onOpenChange={(o) => { if (!o && !salvando) onClose(); }}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1rem)] max-w-3xl flex-col gap-3 overflow-hidden">
        <DialogHeader>
          <DialogTitle>{aberto?.nota ? "Editar nota" : "Nova nota"}</DialogTitle>
          <DialogDescription>Mesmo editor da aba Notas: formatação, colunas, prints colados e links.</DialogDescription>
        </DialogHeader>
        <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome da nota" autoFocus={!aberto?.nota} />
        <div className="min-h-[280px] flex-1 overflow-auto rounded-md border">
          {aberto && (
            <Suspense fallback={<div className="flex h-40 items-center justify-center"><Loader2 className="animate-spin" size={18} /></div>}>
              <EditorNota
                key={aberto.nota?.id ?? "nova"}
                doc={aberto.nota?.doc ?? null}
                textoAntigo={aberto.nota?.conteudo ?? ""}
                onChange={(doc, texto) => { atual.current = { doc, texto }; }}
              />
            </Suspense>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={() => void salvar()} disabled={salvando}>{salvando ? <Loader2 size={14} className="animate-spin" /> : null} Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
