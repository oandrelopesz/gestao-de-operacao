import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Download, Folder, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { IconeArquivo } from "@/components/pdfs/IconeArquivo";
import { baixarMaterial, salvarBlob } from "@/lib/cursoMateriais";
import { TEXTO_MAX_BYTES, ZIP_MAX_BYTES, tipoDePrevia, type Material } from "@/lib/cursoMateriaisArvore";
import { formatarTamanho } from "@/lib/pdfsArvore";

const TIPO_MIME: Record<string, string> = { pdf: "application/pdf" };

/** Mostra o conteúdo de um blob conforme o tipo; ZIP lista pastas e arquivos e abre cada um (inclusive ZIP dentro de ZIP). */
function ConteudoBlob({ nome, blob }: { nome: string; blob: Blob }) {
  const previa = tipoDePrevia(nome);
  const modo = (previa === "zip" && blob.size > ZIP_MAX_BYTES) || (previa === "texto" && blob.size > TEXTO_MAX_BYTES) ? "nenhum" : previa;
  const [url, setUrl] = useState<string | null>(null);
  const [texto, setTexto] = useState<string | null>(null);

  useEffect(() => {
    setUrl(null);
    setTexto(null);
    if (modo === "texto") { void blob.text().then(setTexto); return; }
    if (modo === "pdf" || modo === "imagem" || modo === "video" || modo === "audio") {
      const tipado = TIPO_MIME[modo] && blob.type !== TIPO_MIME[modo] ? new Blob([blob], { type: TIPO_MIME[modo] }) : blob;
      const u = URL.createObjectURL(tipado);
      setUrl(u);
      return () => URL.revokeObjectURL(u);
    }
  }, [blob, modo]);

  const baixar = () => salvarBlob(blob, nome);

  if (modo === "zip") return <ListaZip nome={nome} blob={blob} />;
  if (modo === "nenhum") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <IconeArquivo nome={nome} tamanho={64} />
        <p className="text-sm font-medium">{nome}</p>
        <p className="max-w-sm text-xs text-muted-foreground">Esse formato não abre aqui dentro. Baixe para abrir no programa certo.</p>
        <Button className="gap-1.5" onClick={baixar}><Download size={14} /> Baixar</Button>
      </div>
    );
  }
  if (modo === "texto") {
    return texto === null ? <Carregando /> : (
      <div className="h-full overflow-auto bg-background"><pre className="mx-auto max-w-4xl whitespace-pre-wrap break-words p-6 font-mono text-[13px] leading-relaxed">{texto}</pre></div>
    );
  }
  if (!url) return <Carregando />;
  if (modo === "imagem") return <div className="flex h-full items-center justify-center overflow-auto p-4"><img src={url} alt={nome} className="max-h-full max-w-full object-contain" /></div>;
  if (modo === "video") return <div className="flex h-full items-center justify-center bg-black"><video src={url} controls className="max-h-full max-w-full" /></div>;
  if (modo === "audio") return <div className="flex h-full items-center justify-center p-6"><audio src={url} controls className="w-full max-w-xl" /></div>;
  return <iframe key={url} src={url} title={nome} className="h-full w-full border-0" />;
}

const Carregando = () => (
  <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 size={18} className="animate-spin" /> Carregando…</div>
);

/** Conteúdo de um ZIP: navega pelas pastas internas e abre os arquivos sem extrair antes. */
function ListaZip({ nome, blob }: { nome: string; blob: Blob }) {
  const [zip, setZip] = useState<import("jszip") | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [dir, setDir] = useState("");
  const [aberto, setAberto] = useState<{ nome: string; blob: Blob } | null>(null);

  useEffect(() => {
    let vivo = true;
    setZip(null); setErro(null); setDir(""); setAberto(null);
    import("jszip").then(({ default: JSZip }) => JSZip.loadAsync(blob))
      .then((z) => { if (vivo) setZip(z); })
      .catch(() => { if (vivo) setErro("Não consegui abrir esse ZIP."); });
    return () => { vivo = false; };
  }, [blob]);

  const itens = useMemo(() => {
    if (!zip) return [];
    const pastas = new Set<string>();
    const arquivos: { caminho: string; nome: string }[] = [];
    zip.forEach((caminho, entrada) => {
      if (!caminho.startsWith(dir) || caminho === dir) return;
      const resto = caminho.slice(dir.length);
      const barra = resto.indexOf("/");
      if (barra >= 0) pastas.add(resto.slice(0, barra));
      else if (!entrada.dir) arquivos.push({ caminho, nome: resto });
    });
    return [
      ...[...pastas].sort((a, b) => a.localeCompare(b, "pt-BR")).map((p) => ({ pasta: true as const, nome: p, caminho: `${dir}${p}/` })),
      ...arquivos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((f) => ({ pasta: false as const, ...f })),
    ];
  }, [zip, dir]);

  if (erro) return <div className="p-6 text-sm text-destructive">{erro}</div>;
  if (!zip) return <Carregando />;
  if (aberto) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 border-b px-3 py-1.5">
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setAberto(null)}><ArrowLeft size={14} /> Voltar ao ZIP</Button>
          <span className="truncate text-sm">{aberto.nome}</span>
        </div>
        <div className="relative flex-1"><ConteudoBlob nome={aberto.nome} blob={aberto.blob} /></div>
      </div>
    );
  }
  const abrir = async (caminho: string, n: string) => {
    try { setAberto({ nome: n, blob: await zip.file(caminho)!.async("blob") }); }
    catch { toast.error("Não consegui abrir esse arquivo do ZIP."); }
  };
  const baixarItem = async (caminho: string, n: string) => {
    try { salvarBlob(await zip.file(caminho)!.async("blob"), n); }
    catch { toast.error("Não consegui baixar esse arquivo do ZIP."); }
  };
  return (
    <div className="h-full overflow-auto p-3">
      <p className="mb-2 text-xs text-muted-foreground">{nome}{dir ? ` / ${dir.slice(0, -1).split("/").join(" / ")}` : ""}</p>
      {dir && (
        <button className="mb-1 flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted" onClick={() => setDir(dir.slice(0, dir.slice(0, -1).lastIndexOf("/") + 1))}>
          <ArrowLeft size={14} /> Voltar
        </button>
      )}
      {itens.length === 0 && <p className="p-2 text-sm text-muted-foreground">Vazio.</p>}
      {itens.map((i) => i.pasta ? (
        <button key={i.caminho} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => setDir(i.caminho)}>
          <Folder size={16} className="text-amber-500" /> {i.nome}
        </button>
      ) : (
        <div key={i.caminho} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-muted">
          <button className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm" onClick={() => void abrir(i.caminho, i.nome)}>
            <IconeArquivo nome={i.nome} tamanho={28} /> <span className="truncate">{i.nome}</span>
          </button>
          <Button variant="ghost" size="icon" className="h-8 w-8" title="Baixar" onClick={() => void baixarItem(i.caminho, i.nome)}><Download size={14} /></Button>
        </div>
      ))}
    </div>
  );
}

/** Abre um arquivo do curso em tela cheia, com Baixar e Fechar. */
export function VisualizadorMaterial({ material, onClose }: { material: Material | null; onClose: () => void }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const nome = material?.arquivo_nome || material?.nome || "";
  // Arquivo sem prévia (ou ZIP/texto grande demais) não baixa até clicar em Baixar
  const semPrevia = !material || tipoDePrevia(nome) === "nenhum"
    || (tipoDePrevia(nome) === "zip" && (material.tamanho ?? 0) > ZIP_MAX_BYTES)
    || (tipoDePrevia(nome) === "texto" && (material.tamanho ?? 0) > TEXTO_MAX_BYTES);

  useEffect(() => {
    setBlob(null); setErro(null);
    if (!material || semPrevia) return;
    let vivo = true;
    baixarMaterial(material).then((b) => { if (vivo) setBlob(b); }).catch((e) => { if (vivo) setErro((e as Error)?.message || "Não consegui baixar o arquivo."); });
    return () => { vivo = false; };
  }, [material, semPrevia]);

  const baixar = async () => {
    if (!material) return;
    try { salvarBlob(blob ?? (await baixarMaterial(material)), nome); }
    catch (e) { toast.error((e as Error)?.message || "Não consegui baixar o arquivo."); }
  };

  return (
    <Dialog open={!!material} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        className="flex flex-col gap-0 p-0 overflow-hidden w-[calc(100vw-1rem)] h-[calc(100dvh-1rem)] max-w-none sm:max-w-none sm:w-[calc(100vw-3rem)] sm:h-[calc(100dvh-3rem)] [&>button:last-child]:hidden"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="flex items-center gap-3 border-b px-3 py-2 sm:px-4">
          <IconeArquivo nome={nome || "arquivo"} tamanho={30} />
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-sm font-semibold leading-tight">{material?.nome}</DialogTitle>
            <DialogDescription className="truncate text-[11px]">{material?.tamanho ? formatarTamanho(material.tamanho) : ""}</DialogDescription>
          </div>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void baixar()}><Download size={14} /> Baixar</Button>
          <Button size="sm" className="gap-1.5" onClick={onClose}><X size={14} /> Fechar</Button>
        </div>
        <div className="relative flex-1 bg-muted/40">
          {erro ? <div className="p-6 text-sm text-destructive">{erro}</div>
            : semPrevia ? <ConteudoSemPrevia nome={nome} onBaixar={() => void baixar()} />
            : blob ? <ConteudoBlob nome={nome} blob={blob} /> : <Carregando />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ConteudoSemPrevia({ nome, onBaixar }: { nome: string; onBaixar: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <IconeArquivo nome={nome} tamanho={64} />
      <p className="text-sm font-medium">{nome}</p>
      <p className="max-w-sm text-xs text-muted-foreground">Esse arquivo não abre aqui dentro (formato sem prévia ou grande demais). Baixe para abrir.</p>
      <Button className="gap-1.5" onClick={onBaixar}><Download size={14} /> Baixar</Button>
    </div>
  );
}
