import { useState } from "react";
import { ChevronDown, ChevronRight, Folder, FolderOpen, Home } from "lucide-react";
import { cn } from "@/lib/utils";
import { caminhoDe, filhosDe, type Material } from "@/lib/cursoMateriaisArvore";

interface Props {
  materiais: Material[];
  pastaId: string | null;
  onAbrir: (id: string | null) => void;
  /** Soltar um item arrastado em cima de uma pasta (ou do Geral = null) */
  onSoltar: (destinoId: string | null) => void;
}

function No({ m, materiais, pastaId, nivel, onAbrir, onSoltar }: Props & { m: Material; nivel: number }) {
  const subpastas = filhosDe(materiais, m.id).filter((x) => x.tipo === "pasta");
  const noCaminho = caminhoDe(materiais, pastaId).some((x) => x.id === m.id);
  const [aberto, setAberto] = useState(false);
  const expandido = aberto || noCaminho;
  const ativo = pastaId === m.id;
  return (
    <div>
      <div
        className={cn("group flex items-center gap-1 rounded px-1.5 py-1 text-sm hover:bg-muted", ativo && "bg-muted font-medium")}
        style={{ paddingLeft: 6 + nivel * 14 }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); onSoltar(m.id); }}
      >
        <button className="h-5 w-5 shrink-0 text-muted-foreground" onClick={() => setAberto(!expandido)} aria-label={expandido ? "Recolher" : "Expandir"} disabled={!subpastas.length}>
          {subpastas.length ? (expandido ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : null}
        </button>
        <button className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => onAbrir(m.id)}>
          {expandido ? <FolderOpen size={15} className="shrink-0 text-amber-500" /> : <Folder size={15} className="shrink-0 text-amber-500" />}
          <span className="truncate">{m.nome}</span>
        </button>
      </div>
      {expandido && subpastas.map((s) => <No key={s.id} m={s} materiais={materiais} pastaId={pastaId} nivel={nivel + 1} onAbrir={onAbrir} onSoltar={onSoltar} />)}
    </div>
  );
}

export function ArvoreLateral(props: Props) {
  const raizes = filhosDe(props.materiais, null).filter((x) => x.tipo === "pasta");
  return (
    <nav className="space-y-0.5" aria-label="Pastas do curso">
      <div
        className={cn("flex items-center gap-1.5 rounded px-2 py-1 text-sm hover:bg-muted", props.pastaId === null && "bg-muted font-medium")}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); props.onSoltar(null); }}
      >
        <button className="flex flex-1 items-center gap-1.5 text-left" onClick={() => props.onAbrir(null)}><Home size={15} /> Geral</button>
      </div>
      {raizes.map((r) => <No key={r.id} m={r} {...props} nivel={0} />)}
    </nav>
  );
}
