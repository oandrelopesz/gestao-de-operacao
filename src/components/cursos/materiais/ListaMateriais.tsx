import { ArrowDown, ArrowUp, Download, ExternalLink, Folder, FolderInput, Link2, MoreVertical, Plus, NotebookText, Pencil, PlayCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IconeArquivo } from "@/components/pdfs/IconeArquivo";
import { caminhoDe, filhosDe, tamanhoDaPasta, type Material } from "@/lib/cursoMateriaisArvore";
import { formatarTamanho } from "@/lib/pdfsArvore";
import { cn } from "@/lib/utils";

export interface AcoesLista {
  onAbrirPasta: (id: string) => void;
  onAbrirArquivo: (m: Material) => void;
  onAbrirNota: (m: Material) => void;
  onEditar: (m: Material) => void;
  onMover: (m: Material) => void;
  onExcluir: (m: Material) => void;
  onSubir: (m: Material) => void;
  onDescer: (m: Material) => void;
  onBaixarPasta: (m: Material) => void;
  onBaixarArquivo: (m: Material) => void;
  /** Arrastar um item (ou os selecionados) e soltar em uma pasta da lista */
  onArrastarPara: (itemId: string, pastaId: string) => void;
  /** Início do arrasto de um item da lista (a rota guarda o id para soltar na árvore) */
  onIniciarArraste: (id: string) => void;
  /** Abrir o diálogo de link já dentro da pasta, sem entrar nela */
  onAdicionarLinkNaPasta: (pasta: Material) => void;
}

const previa = (m: Material) => (m.conteudo ?? "").replace(/\s+/g, " ").trim().slice(0, 120);

/** Até 3 links da pasta como chips clicáveis; "+N" abre a pasta. */
function ChipsDeLinks({ pasta, todos, onAbrirPasta }: { pasta: Material; todos: Material[]; onAbrirPasta: (id: string) => void }) {
  const links = filhosDe(todos, pasta.id).filter((x) => x.tipo === "link" && x.url);
  if (!links.length) return null;
  const chip = "inline-flex max-w-[11rem] items-center gap-1 rounded-full border bg-blue-500/10 px-2 py-0.5 text-xs text-blue-600 hover:bg-blue-500/20 dark:text-blue-400";
  return (
    <div className="mt-1 flex flex-wrap gap-1 pl-12">
      {links.slice(0, 3).map((l) => (
        <a key={l.id} href={l.url!} target="_blank" rel="noopener noreferrer" className={chip} title={l.nome} onClick={(e) => e.stopPropagation()}>
          <Link2 size={11} className="shrink-0" /><span className="truncate">{l.nome}</span>
        </a>
      ))}
      {links.length > 3 && (
        <button type="button" className={cn(chip, "text-muted-foreground")} onClick={() => onAbrirPasta(pasta.id)} title="Abrir a pasta">+{links.length - 3}</button>
      )}
    </div>
  );
}

export function ListaMateriais({ itens, todos, buscando, selecionados, onSelecionar, acoes }: {
  itens: Material[]; todos: Material[]; buscando: boolean; selecionados: Set<string>; onSelecionar: (id: string, marcado: boolean) => void; acoes: AcoesLista;
}) {
  if (!itens.length) {
    return <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{buscando ? "Nada encontrado." : "Nada aqui ainda. Crie uma pasta, suba arquivos, adicione um link ou escreva uma nota."}</p>;
  }
  const local = (m: Material) => caminhoDe(todos, m.parent_id).map((p) => p.nome).join(" / ");
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {itens.map((m, idx) => {
        const abrir = () => (m.tipo === "pasta" ? acoes.onAbrirPasta(m.id) : m.tipo === "arquivo" ? acoes.onAbrirArquivo(m)
          : m.tipo === "nota" ? acoes.onAbrirNota(m) : window.open(m.url!, "_blank", "noopener"));
        return (
          <li
            key={m.id}
            className={cn("flex items-center gap-3 px-3 py-2", selecionados.has(m.id) && "bg-muted/60")}
            draggable
            onDragStart={(e) => { e.dataTransfer.setData("text/plain", m.id); e.dataTransfer.effectAllowed = "move"; acoes.onIniciarArraste(m.id); }}
            onDragOver={m.tipo === "pasta" ? (e) => e.preventDefault() : undefined}
            onDrop={m.tipo === "pasta" ? (e) => { e.preventDefault(); const id = e.dataTransfer.getData("text/plain"); if (id && id !== m.id) acoes.onArrastarPara(id, m.id); } : undefined}
          >
            <Checkbox checked={selecionados.has(m.id)} onCheckedChange={(v) => onSelecionar(m.id, v === true)} aria-label={`Selecionar ${m.nome}`} />
            <div className="min-w-0 flex-1">
            <button className="flex w-full min-w-0 items-center gap-3 text-left" onClick={abrir}>
              {m.tipo === "pasta" ? <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500"><Folder size={18} /></span>
                : m.tipo === "link" ? <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-500/10 text-blue-500"><Link2 size={18} /></span>
                : m.tipo === "nota" ? <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/10 text-violet-500"><NotebookText size={18} /></span>
                : <IconeArquivo nome={m.arquivo_nome || m.nome} tamanho={36} />}
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{m.nome}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {m.tipo === "pasta" ? `Pasta · ${formatarTamanho(tamanhoDaPasta(todos, m.id))}`
                    : m.tipo === "arquivo" ? formatarTamanho(m.tamanho ?? 0)
                    : m.tipo === "link" ? m.url : previa(m) || "Nota vazia"}
                  {buscando && local(m) ? ` · ${local(m)}` : ""}
                </span>
              </span>
            </button>
            {m.tipo === "pasta" && <ChipsDeLinks pasta={m} todos={todos} onAbrirPasta={acoes.onAbrirPasta} />}
            </div>
            {m.tipo === "pasta" && (
              <Button size="icon" variant="ghost" className="h-8 w-8" title="Adicionar link nesta pasta" aria-label="Adicionar link nesta pasta" onClick={() => acoes.onAdicionarLinkNaPasta(m)}>
                <Plus size={14} /><Link2 size={14} className="-ml-1" />
              </Button>
            )}
            {m.tipo === "pasta" && m.url && (
              <Button size="sm" variant="outline" className="hidden gap-1.5 sm:inline-flex" onClick={() => window.open(m.url!, "_blank", "noopener")}>
                <PlayCircle size={14} /> Abrir aula
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Ações"><MoreVertical size={16} /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {m.tipo === "pasta" && m.url && <DropdownMenuItem className="gap-2 sm:hidden" onClick={() => window.open(m.url!, "_blank", "noopener")}><PlayCircle size={14} /> Abrir aula</DropdownMenuItem>}
                {m.tipo === "pasta" && <DropdownMenuItem className="gap-2" onClick={() => acoes.onAdicionarLinkNaPasta(m)}><Link2 size={14} /> Adicionar link aqui</DropdownMenuItem>}
                {m.tipo === "link" && <DropdownMenuItem className="gap-2" onClick={() => window.open(m.url!, "_blank", "noopener")}><ExternalLink size={14} /> Abrir link</DropdownMenuItem>}
                {m.tipo === "arquivo" && <DropdownMenuItem className="gap-2" onClick={() => acoes.onBaixarArquivo(m)}><Download size={14} /> Baixar</DropdownMenuItem>}
                {m.tipo === "pasta" && <DropdownMenuItem className="gap-2" onClick={() => acoes.onBaixarPasta(m)}><Download size={14} /> Baixar pasta (ZIP)</DropdownMenuItem>}
                <DropdownMenuItem className="gap-2" onClick={() => acoes.onEditar(m)}><Pencil size={14} /> {m.tipo === "arquivo" ? "Renomear" : "Editar"}</DropdownMenuItem>
                <DropdownMenuItem className="gap-2" onClick={() => acoes.onMover(m)}><FolderInput size={14} /> Mover</DropdownMenuItem>
                {!buscando && idx > 0 && <DropdownMenuItem className="gap-2" onClick={() => acoes.onSubir(m)}><ArrowUp size={14} /> Subir</DropdownMenuItem>}
                {!buscando && idx < itens.length - 1 && <DropdownMenuItem className="gap-2" onClick={() => acoes.onDescer(m)}><ArrowDown size={14} /> Descer</DropdownMenuItem>}
                <DropdownMenuItem className="gap-2 text-red-500 focus:text-red-500" onClick={() => acoes.onExcluir(m)}><Trash2 size={14} /> Excluir</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        );
      })}
    </ul>
  );
}
