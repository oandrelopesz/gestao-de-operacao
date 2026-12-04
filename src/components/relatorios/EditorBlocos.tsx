import { useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ImagePlus, Loader2, MessageSquareText, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { enviarR2, urlFixa } from "@/lib/r2";
import type { BlocoEnvio } from "@/lib/relatoriosApi";

const TIPOS_IMAGEM = ["image/png", "image/jpeg", "image/webp"];
const MAX_IMAGEM = 5 * 1024 * 1024;

export const blocosIncompletos = (blocos: BlocoEnvio[]) => blocos.some((b) => (b.tipo === "texto" && !b.texto.trim()) || (b.tipo === "imagem" && !b.imagem_caminho));

/* Lista editável de blocos (texto, imagem, relatório fixo) da sequência de envio. Usada na sequência da agência e na do cliente. */
export function EditorBlocos({ blocos, setBlocos, carregando = false }: { blocos: BlocoEnvio[]; setBlocos: React.Dispatch<React.SetStateAction<BlocoEnvio[]>>; carregando?: boolean }) {
  const [enviandoImg, setEnviandoImg] = useState<number | null>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const mudar = (i: number, b: BlocoEnvio) => setBlocos((l) => l.map((x, k) => (k === i ? b : x)));
  const mover = (i: number, d: -1 | 1) => setBlocos((l) => {
    const j = i + d; if (j < 0 || j >= l.length) return l;
    const c = [...l]; [c[i], c[j]] = [c[j], c[i]]; return c;
  });
  const tirar = (i: number) => setBlocos((l) => l.filter((_, k) => k !== i));
  const add = (b: BlocoEnvio) => setBlocos((l) => { const c = [...l]; const r = c.findIndex((x) => x.tipo === "relatorio"); c.splice(r < 0 ? c.length : r, 0, b); return c; });

  const subirImagem = async (i: number, f: File | undefined) => {
    if (!f) return;
    if (!TIPOS_IMAGEM.includes(f.type)) return void toast.error("Use PNG, JPG ou WebP.");
    if (f.size > MAX_IMAGEM) return void toast.error("A imagem passa de 5 MB.");
    setEnviandoImg(i);
    try {
      const caminho = `relatorios-envio/${crypto.randomUUID()}.${f.type.split("/")[1].replace("jpeg", "jpg")}`;
      await enviarR2("arquivos", caminho, f, f.type);
      const atual = blocos[i];
      mudar(i, { tipo: "imagem", imagem_caminho: caminho, legenda: atual?.tipo === "imagem" ? atual.legenda : "" });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível enviar a imagem."); }
    finally { setEnviandoImg(null); }
  };

  return (
    <>
      {carregando ? <p className="text-sm text-muted-foreground"><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Carregando…</p> : (
              <ol className="space-y-2">
                {blocos.map((b, i) => (
                  <li key={i} className="rounded-lg border bg-card p-3">
                    <div className="mb-2 flex items-center gap-1 text-xs font-medium text-muted-foreground">
                      <span className="mr-auto">{i + 1}. {b.tipo === "texto" ? "Texto" : b.tipo === "imagem" ? "Imagem" : "Relatório (fixo)"}</span>
                      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={i === 0} onClick={() => mover(i, -1)} aria-label="Subir"><ArrowUp className="h-4 w-4" /></Button>
                      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={i === blocos.length - 1} onClick={() => mover(i, 1)} aria-label="Descer"><ArrowDown className="h-4 w-4" /></Button>
                      {b.tipo !== "relatorio" && <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => tirar(i)} aria-label="Remover bloco"><Trash2 className="h-4 w-4" /></Button>}
                    </div>
                    {b.tipo === "texto" && <Textarea value={b.texto} rows={3} placeholder="Bom dia, pessoal! Segue abaixo nosso relatório de performance semanal" onChange={(e) => mudar(i, { tipo: "texto", texto: e.target.value })} />}
                    {b.tipo === "imagem" && (
                      <div className="space-y-2">
                        {b.imagem_caminho
                          ? <img src={urlFixa("arquivos", b.imagem_caminho)} alt="Arte do envio" className="max-h-40 rounded-md border object-contain" />
                          : <p className="text-sm text-muted-foreground">Nenhuma imagem escolhida.</p>}
                        <div className="flex flex-wrap items-center gap-2">
                          <Button type="button" size="sm" variant="outline" disabled={enviandoImg === i} onClick={() => { arquivoRef.current!.dataset.i = String(i); arquivoRef.current!.click(); }}>
                            {enviandoImg === i ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-1.5 h-4 w-4" />}{b.imagem_caminho ? "Trocar imagem" : "Escolher imagem"}
                          </Button>
                          <span className="text-xs text-muted-foreground">PNG, JPG ou WebP, até 5 MB</span>
                        </div>
                        <Input value={b.legenda ?? ""} placeholder="Legenda (opcional)" onChange={(e) => mudar(i, { ...b, legenda: e.target.value })} />
                      </div>
                    )}
                    {b.tipo === "relatorio" && <p className="text-sm text-muted-foreground">Aqui entra o relatório gerado da semana de cada cliente.</p>}
                  </li>
                ))}
              </ol>
            )}
            <input ref={arquivoRef} type="file" accept={TIPOS_IMAGEM.join(",")} className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; const i = Number(e.currentTarget.dataset.i); e.target.value = ""; void subirImagem(i, f); }} />

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => add({ tipo: "texto", texto: "" })}><MessageSquareText className="mr-1.5 h-4 w-4" />Adicionar texto</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => add({ tipo: "imagem", imagem_caminho: "" })}><ImagePlus className="mr-1.5 h-4 w-4" />Adicionar imagem</Button>
            </div>

    </>
  );
}
