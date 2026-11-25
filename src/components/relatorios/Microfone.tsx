import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { transcreverAudio } from "@/lib/relatoriosApi";
import { cn } from "@/lib/utils";

/** Botão de ditado: clique para gravar, clique de novo para parar. O texto transcrito volta em `onTexto`. */
export function Microfone({ onTexto, onParcial, className }: { onTexto: (texto: string) => void; onParcial?: (texto: string) => void; className?: string }) {
  const [estado, setEstado] = useState<"parado" | "gravando" | "enviando">("parado");
  const gravador = useRef<MediaRecorder | null>(null);
  const fluxo = useRef<MediaStream | null>(null);
  const previa = useRef<{ stop: () => void } | null>(null);
  useEffect(() => () => { fluxo.current?.getTracks().forEach((t) => t.stop()); previa.current?.stop(); }, []);

  /** Prévia ao vivo: o reconhecimento do navegador só mostra a frase se formando; o texto final vem sempre da transcrição da OpenAI. */
  const iniciarPrevia = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!SR || !onParcial) return;
    try {
      const r = new SR();
      r.lang = "pt-BR"; r.continuous = true; r.interimResults = true;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      r.onresult = (e: any) => onParcial(Array.from(e.results as ArrayLike<any>).map((x) => x[0].transcript).join(" ").trim());
      r.onend = () => { if (previa.current === r) { try { r.start(); } catch { /* já parou */ } } };
      previa.current = r;
      r.start();
    } catch { previa.current = null; }
  };
  const pararPrevia = () => { const r = previa.current; previa.current = null; try { r?.stop(); } catch { /* ok */ } onParcial?.(""); };

  const iniciar = async () => {
    try {
      fluxo.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast.error("Não consegui acessar o microfone. Libere a permissão no navegador.");
      return;
    }
    const pedacos: Blob[] = [];
    const g = new MediaRecorder(fluxo.current);
    g.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data); };
    g.onstop = async () => {
      fluxo.current?.getTracks().forEach((t) => t.stop());
      setEstado("enviando");
      // A prévia segue visível até o texto final chegar; some junto com ele.
      try { onTexto(await transcreverAudio(new Blob(pedacos, { type: g.mimeType || "audio/webm" }))); }
      catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível transcrever o áudio."); }
      finally { pararPrevia(); setEstado("parado"); }
    };
    gravador.current = g;
    g.start();
    setEstado("gravando");
    iniciarPrevia();
  };

  const clicar = () => (estado === "gravando" ? gravador.current?.stop() : estado === "parado" ? void iniciar() : undefined);

  return (
    <button
      type="button" onClick={clicar} disabled={estado === "enviando"}
      aria-label={estado === "gravando" ? "Parar gravação" : "Ditar o resumo da semana"}
      title={estado === "gravando" ? "Parar e transcrever" : "Ditar (clique para gravar)"}
      className={cn(
        "flex h-8 w-8 items-center justify-center rounded-full border bg-background shadow-sm transition-colors hover:bg-muted disabled:opacity-60",
        estado === "gravando" && "animate-pulse border-red-500 bg-red-500 text-white hover:bg-red-600",
        className,
      )}
    >
      {estado === "enviando" ? <Loader2 className="h-4 w-4 animate-spin" /> : estado === "gravando" ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-4 w-4" />}
    </button>
  );
}
