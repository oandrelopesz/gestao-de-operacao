import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, FilePlus2, FolderPlus, FolderUp, Link2, Loader2, NotebookText, ArrowLeft, Search, Trash2, FolderInput } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { atualizarMaterial, baixarMaterial, baixarPastaZip, reordenar, salvarBlob } from "@/lib/cursoMateriais";
import { caminhoDe, filhosDe, podeMover, tamanhoDoCurso, type Material } from "@/lib/cursoMateriaisArvore";
import { useBusca } from "@/lib/useBusca";
import { useMateriais, useTotalR2 } from "@/components/cursos/materiais/useMateriais";
import { ArvoreLateral } from "@/components/cursos/materiais/ArvoreLateral";
import { ListaMateriais } from "@/components/cursos/materiais/ListaMateriais";
import { ConsumoR2 } from "@/components/cursos/materiais/ConsumoR2";
import { PainelEnvio, usePainelEnvio } from "@/components/cursos/materiais/PainelEnvio";
import { ExcluirDialog, LinkDialog, MoverDialog, PastaDialog, RenomearDialog } from "@/components/cursos/materiais/DialogosMateriais";
import { NotaDialog } from "@/components/cursos/materiais/NotaDialog";
import { VisualizadorMaterial } from "@/components/cursos/materiais/VisualizadorMaterial";
import { useEstadoF5 } from "@/lib/estadoF5";

export const Route = createFileRoute("/_authenticated/cursos_/$id")({ component: MateriaisDoCurso });

function MateriaisDoCurso() {
  const { id: cursoId } = Route.useParams();
  const navigate = useNavigate();
  const { materiais, carregando } = useMateriais(cursoId);
  const totalR2 = useTotalR2();
  const envio = usePainelEnvio(cursoId, materiais);

  const [nomeCurso, setNomeCurso] = useState("");
  const [assistindo, setAssistindo] = useState(false);
  const [pastaId, setPastaId] = useEstadoF5<string | null>("pasta", null);
  const [busca, setBusca] = useEstadoF5("busca", "");
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [pastaDlg, setPastaDlg] = useState<{ pasta: Material | null; parentId: string | null } | null>(null);
  const [linkDlg, setLinkDlg] = useState<{ link: Material | null; parentId: string | null } | null>(null);
  const [notaDlg, setNotaDlg] = useState<{ nota: Material | null; parentId: string | null } | null>(null);
  const [renomear, setRenomear] = useState<Material | null>(null);
  const [mover, setMover] = useState<Material[] | null>(null);
  const [excluir, setExcluir] = useState<Material[] | null>(null);
  const [vendo, setVendo] = useState<Material | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const inputArquivos = useRef<HTMLInputElement>(null);
  const inputPasta = useRef<HTMLInputElement>(null);
  const arrastadoRef = useRef<string>("");

  useEffect(() => {
    void supabase.from("cursos").select("nome, em_andamento").eq("id", cursoId).maybeSingle().then(({ data }) => { setNomeCurso(data?.nome ?? ""); setAssistindo(!!data?.em_andamento); });
  }, [cursoId]);

  // Se a pasta aberta sumir (excluída aqui ou em outra aba), volta ao Geral
  useEffect(() => {
    if (pastaId && !carregando && !materiais.some((m) => m.id === pastaId)) setPastaId(null);
  }, [materiais, pastaId, carregando]);
  // `webkitdirectory` não está nos tipos do React
  useEffect(() => { inputPasta.current?.setAttribute("webkitdirectory", ""); }, []);

  const resultadoBusca = useBusca(materiais, busca, (m) => [m.nome, m.arquivo_nome, m.descricao, m.conteudo, m.url]);
  const itens = useMemo(
    () => (busca.trim() ? resultadoBusca.itens : filhosDe(materiais, pastaId)),
    [materiais, pastaId, busca, resultadoBusca.itens],
  );

  const caminho = useMemo(() => caminhoDe(materiais, pastaId), [materiais, pastaId]);
  const pastaAtual = caminho[caminho.length - 1] ?? null;
  const itensSelecionados = materiais.filter((m) => selecionados.has(m.id));

  const subir = (arquivos: File[]) => void envio.enviar(arquivos, pastaId);
  const soltarItem = async (itemId: string, destinoId: string | null) => {
    if (!podeMover(materiais, itemId, destinoId)) { toast.error("Não dá para mover para dentro de si mesmo."); return; }
    const ids = selecionados.has(itemId) ? [...selecionados] : [itemId];
    try { for (const i of ids) if (podeMover(materiais, i, destinoId)) await atualizarMaterial(i, { parent_id: destinoId }); setSelecionados(new Set()); }
    catch { toast.error("Não consegui mover."); }
  };
  const trocar = async (m: Material, delta: -1 | 1) => {
    const irmaos = filhosDe(materiais, m.parent_id);
    const i = irmaos.findIndex((x) => x.id === m.id);
    const j = i + delta;
    if (j < 0 || j >= irmaos.length) return;
    const ordem = irmaos.map((x) => x.id);
    [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
    try { await reordenar(ordem); } catch { toast.error("Não consegui reordenar."); }
  };
  const baixarArquivo = async (m: Material) => {
    try { salvarBlob(await baixarMaterial(m), m.arquivo_nome || m.nome); } catch (e) { toast.error((e as Error)?.message || "Não consegui baixar."); }
  };
  const baixarPasta = async (m: Material) => {
    const t = toast.loading("Montando o ZIP…");
    try { await baixarPastaZip(m, materiais); toast.success("ZIP pronto.", { id: t }); } catch { toast.error("Não consegui montar o ZIP.", { id: t }); }
  };

  return (
    <div
      className="mx-auto max-w-6xl space-y-4 px-4 py-6"
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setArrastando(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setArrastando(false); }}
      onDrop={async (e) => {
        setArrastando(false);
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        subir(await arquivosDoDrop(e.dataTransfer));
      }}
    >
      <header className="space-y-2">
        <div className="-ml-2 flex flex-wrap gap-1">
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => navigate({ to: "/cursos/materiais" })}><ArrowLeft size={14} /> Materiais dos cursos</Button>
          <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/cursos" })}>Cursos</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">{nomeCurso || "Curso"}</h1>
          {assistindo && <Badge className="h-5 border-transparent bg-emerald-600 text-[10px] font-semibold text-white hover:bg-emerald-600">Assistindo</Badge>}
        </div>
        <ConsumoR2 cursoBytes={tamanhoDoCurso(materiais)} totalBytes={totalR2} />
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" className="gap-1.5" onClick={() => setPastaDlg({ pasta: null, parentId: pastaId })}><FolderPlus size={14} /> Nova pasta</Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => inputArquivos.current?.click()}><FilePlus2 size={14} /> Subir arquivos</Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => inputPasta.current?.click()}><FolderUp size={14} /> Subir pasta</Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setLinkDlg({ link: null, parentId: pastaId })}><Link2 size={14} /> Adicionar link</Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setNotaDlg({ nota: null, parentId: pastaId })}><NotebookText size={14} /> Nova nota</Button>
        <div className="relative ml-auto w-full sm:w-64">
          <Search size={14} className="absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nos materiais" className="pl-8" />
        </div>
        <input ref={inputArquivos} type="file" multiple hidden onChange={(e) => { subir(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <input ref={inputPasta} type="file" multiple hidden onChange={(e) => { subir(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      </div>

      <PainelEnvio itens={envio.itens} ocupado={envio.ocupado} temFalha={envio.temFalha} onTentarDeNovo={() => void envio.tentarDeNovo(pastaId)} onLimpar={envio.limpar} />

      {itensSelecionados.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
          <span>{itensSelecionados.length} selecionados</span>
          <Button size="sm" variant="outline" className="ml-auto gap-1.5" onClick={() => setMover(itensSelecionados)}><FolderInput size={14} /> Mover</Button>
          <Button size="sm" variant="destructive" className="gap-1.5" onClick={() => setExcluir(itensSelecionados)}><Trash2 size={14} /> Excluir</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelecionados(new Set())}>Limpar</Button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-[240px_1fr]">
        <aside className="hidden md:block"><ArvoreLateral materiais={materiais} pastaId={pastaId} onAbrir={(i) => { setPastaId(i); setBusca(""); }} onSoltar={(d) => void soltarItem(arrastadoRef.current, d)} /></aside>
        <section className="min-w-0 space-y-3">
          <nav className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground" aria-label="Caminho">
            <button className="hover:text-foreground" onClick={() => setPastaId(null)}>Geral</button>
            {caminho.map((p) => (
              <span key={p.id} className="flex items-center gap-1"><ChevronRight size={12} /><button className="hover:text-foreground" onClick={() => setPastaId(p.id)}>{p.nome}</button></span>
            ))}
            {pastaAtual?.url && <Button size="sm" variant="link" className="ml-2 h-auto p-0" onClick={() => window.open(pastaAtual.url!, "_blank", "noopener")}>Abrir aula</Button>}
          </nav>
          {carregando ? <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> Carregando…</div> : (
            <ListaMateriais
              itens={itens} todos={materiais} buscando={!!busca.trim()} selecionados={selecionados}
              onSelecionar={(i, v) => setSelecionados((s) => { const n = new Set(s); if (v) n.add(i); else n.delete(i); return n; })}
              acoes={{
                onAbrirPasta: (i) => { setPastaId(i); setBusca(""); },
                onAbrirArquivo: setVendo,
                onAbrirNota: (m) => setNotaDlg({ nota: m, parentId: m.parent_id }),
                onEditar: (m) => (m.tipo === "pasta" ? setPastaDlg({ pasta: m, parentId: m.parent_id })
                  : m.tipo === "link" ? setLinkDlg({ link: m, parentId: m.parent_id })
                  : m.tipo === "nota" ? setNotaDlg({ nota: m, parentId: m.parent_id }) : setRenomear(m)),
                onMover: (m) => setMover([m]),
                onExcluir: (m) => setExcluir([m]),
                onSubir: (m) => void trocar(m, -1),
                onDescer: (m) => void trocar(m, 1),
                onBaixarPasta: (m) => void baixarPasta(m),
                onBaixarArquivo: (m) => void baixarArquivo(m),
                onArrastarPara: (itemId, destino) => void soltarItem(itemId, destino),
                onIniciarArraste: (i) => { arrastadoRef.current = i; },
                onAdicionarLinkNaPasta: (pasta) => setLinkDlg({ link: null, parentId: pasta.id }),
              }}
            />
          )}
        </section>
      </div>

      {arrastando && <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/80 text-lg font-medium">Solte para enviar{pastaAtual ? ` em "${pastaAtual.nome}"` : " ao Geral"}</div>}

      <PastaDialog aberto={pastaDlg} cursoId={cursoId} materiais={materiais} onClose={() => setPastaDlg(null)} />
      <LinkDialog aberto={linkDlg} cursoId={cursoId} materiais={materiais} onClose={() => setLinkDlg(null)} />
      <NotaDialog aberto={notaDlg} cursoId={cursoId} materiais={materiais} onClose={() => setNotaDlg(null)} />
      <RenomearDialog item={renomear} onClose={() => setRenomear(null)} />
      <MoverDialog itens={mover} materiais={materiais} onClose={() => { setMover(null); setSelecionados(new Set()); }} />
      <ExcluirDialog itens={excluir} materiais={materiais} onClose={() => { setExcluir(null); setSelecionados(new Set()); }} />
      <VisualizadorMaterial material={vendo} onClose={() => setVendo(null)} />
    </div>
  );
}

/**
 * Arquivos de um drop. Pasta arrastada vem como entrada de diretório: percorre a árvore e devolve os
 * arquivos com `webkitRelativePath` preenchido (o navegador só preenche isso no seletor de pasta).
 */
async function arquivosDoDrop(dt: DataTransfer): Promise<File[]> {
  const entradas = Array.from(dt.items ?? []).map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
  if (!entradas.length) return Array.from(dt.files);
  const saida: File[] = [];
  const lerTodos = (leitor: FileSystemDirectoryReader) =>
    new Promise<FileSystemEntry[]>((resolve, reject) => {
      const acumulado: FileSystemEntry[] = [];
      const passo = () => leitor.readEntries((lote) => { if (!lote.length) resolve(acumulado); else { acumulado.push(...lote); passo(); } }, reject);
      passo();
    });
  const visitar = async (e: FileSystemEntry, prefixo: string): Promise<void> => {
    if (e.isFile) {
      const f = await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej));
      Object.defineProperty(f, "webkitRelativePath", { value: prefixo ? `${prefixo}/${f.name}` : "" });
      saida.push(f);
    } else if (e.isDirectory) {
      const caminho = prefixo ? `${prefixo}/${e.name}` : e.name;
      for (const filho of await lerTodos((e as FileSystemDirectoryEntry).createReader())) await visitar(filho, caminho);
    }
  };
  for (const e of entradas) await visitar(e, "");
  return saida;
}
