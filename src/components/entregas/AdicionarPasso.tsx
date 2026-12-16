import { useEffect, useRef, useState, type ReactNode } from "react";
import { FileUp, FolderUp, Type } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { GravadorAudio } from "@/components/atendimento/GravadorAudio";
import { adicionarArquivo, adicionarTexto, type Entrega } from "@/lib/entregas";
import { arquivosDoDrop } from "@/lib/entregasArrastar";
import { cn } from "@/lib/utils";

type Item = { file: File; nome: string };
const msg = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado.");

/** Barra de adição de passos. Também é o contêiner que recebe arrastar e soltar e Ctrl+V; a escada entra como `children`. */
export function AdicionarPasso({ entrega, onMudou, children }: { entrega: Entrega; onMudou: () => void; children?: ReactNode }) {
  const [subindo, setSubindo] = useState<{ nome: string; fracao: number }[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [escrevendo, setEscrevendo] = useState(false);
  const [texto, setTexto] = useState("");
  const [sobre, setSobre] = useState(false);
  const arq = useRef<HTMLInputElement>(null), pasta = useRef<HTMLInputElement>(null);
  const passos = useRef(entrega.passos);
  passos.current = entrega.passos;
  const proximaOrdem = () => Math.max(-1, ...passos.current.map((p) => p.ordem)) + 1;
  const travado = ocupado || gravando;

  const subir = async (lista: Item[]) => {
    if (!lista.length) return;
    setOcupado(true);
    let o = proximaOrdem();
    for (const { file, nome } of lista) {
      setSubindo((s) => [...s, { nome, fracao: 0 }]);
      try {
        await adicionarArquivo(entrega.id, file, nome, o++, (f) => setSubindo((s) => s.map((x) => (x.nome === nome ? { ...x, fracao: f } : x))));
      } catch (e) { toast.error(`${nome}: ${msg(e)}`); }
      setSubindo((s) => s.filter((x) => x.nome !== nome));
    }
    setOcupado(false);
    onMudou();
  };
  const criarTexto = async (t: string) => {
    if (!t.trim()) return;
    setOcupado(true);
    try { await adicionarTexto(entrega.id, t.trim(), proximaOrdem()); onMudou(); return true; }
    catch (e) { toast.error(msg(e)); } finally { setOcupado(false); }
  };

  // Ctrl+V só no desktop e só com o cartão aberto (este componente só existe aberto).
  const subirRef = useRef(subir), textoRef = useRef(criarTexto);
  const travadoRef = useRef(travado);
  subirRef.current = subir; textoRef.current = criarTexto; travadoRef.current = travado;
  useEffect(() => {
    const colar = (ev: ClipboardEvent) => {
      const a = document.activeElement as HTMLElement | null;
      if (a && (/^(INPUT|TEXTAREA)$/.test(a.tagName) || a.isContentEditable)) return;
      const cd = ev.clipboardData;
      if (!cd || travadoRef.current) return; // durante um envio a ordem dos passos ainda não fechou
      if (cd.files.length) {
        ev.preventDefault();
        const h = new Date(), z = (n: number) => String(n).padStart(2, "0");
        void subirRef.current(Array.from(cd.files).map((f, i) => ({
          file: f, nome: f.name && f.name !== "image.png" ? f.name : `print-${z(h.getHours())}${z(h.getMinutes())}${z(h.getSeconds())}${i ? `-${i + 1}` : ""}.png`,
        })));
      } else {
        const t = cd.getData("text/plain");
        if (t.trim()) { ev.preventDefault(); void textoRef.current(t); }
      }
    };
    window.addEventListener("paste", colar);
    return () => window.removeEventListener("paste", colar);
  }, []);

  const doInput = (el: HTMLInputElement | null) => {
    const l = Array.from(el?.files ?? []).map((file) => ({ file, nome: file.webkitRelativePath || file.name }));
    if (el) el.value = "";
    void subir(l);
  };

  return (
    <div className={cn("space-y-3 rounded-lg border border-transparent", sobre && "border-dashed border-primary bg-primary/5")}
      onDragOver={(e) => { e.preventDefault(); setSobre(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(false); }}
      onDrop={async (e) => { e.preventDefault(); setSobre(false); if (!travado) void subir(await arquivosDoDrop(e.dataTransfer)); }}>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="max-lg:h-10" disabled={travado} onClick={() => setEscrevendo((v) => !v)}><Type size={14} /> Texto ou link</Button>
        <GravadorAudio disabled={ocupado} onGravado={(f) => void subir([{ file: f, nome: f.name }])} onGravando={setGravando} />
        <Button variant="outline" size="sm" className="max-lg:h-10" disabled={travado} onClick={() => arq.current?.click()}><FileUp size={14} /> Arquivo</Button>
        <Button variant="outline" size="sm" className="max-lg:h-10" disabled={travado} onClick={() => pasta.current?.click()}><FolderUp size={14} /> Pasta</Button>
        <input ref={arq} type="file" multiple hidden onChange={(e) => doInput(e.currentTarget)} />
        <input ref={pasta} type="file" hidden onChange={(e) => doInput(e.currentTarget)}
          {...({ webkitdirectory: "", directory: "", multiple: true } as Record<string, unknown>)} />
      </div>
      <p className="text-xs text-muted-foreground max-lg:hidden">Cole com Ctrl+V ou Cmd+V, ou arraste arquivos e pastas aqui.</p>

      {escrevendo && (
        <div className="space-y-2">
          <Textarea rows={3} autoFocus value={texto} placeholder="Escreva o texto ou cole um link" onChange={(e) => setTexto(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" className="max-lg:h-10" disabled={ocupado || !texto.trim()}
              onClick={async () => { if (await criarTexto(texto)) { setTexto(""); setEscrevendo(false); } }}>Adicionar</Button>
            <Button size="sm" variant="ghost" className="max-lg:h-10" onClick={() => setEscrevendo(false)}>Cancelar</Button>
          </div>
        </div>
      )}

      {subindo.length > 0 && (
        <ul className="space-y-1">
          {subindo.map((s) => (
            <li key={s.nome} className="space-y-0.5">
              <p className="truncate text-xs text-muted-foreground">{s.nome}</p>
              <div className="h-1.5 overflow-hidden rounded bg-muted"><div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(s.fracao * 100)}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
      {children}
    </div>
  );
}
