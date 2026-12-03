import { useEffect, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const FORMATOS = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"];
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Grava áudio pelo microfone e devolve um arquivo. `auto` começa a gravar assim que aparece. `onGravando` avisa quem está em volta para travar o envio. */
export function GravadorAudio({ onGravado, onGravando, auto = false, disabled = false }: { onGravado: (f: File) => void; onGravando?: (v: boolean) => void; auto?: boolean; disabled?: boolean }) {
  const [gravando, setGravando] = useState(false);
  const [seg, setSeg] = useState(0);
  const gravador = useRef<MediaRecorder | null>(null);
  const fluxo = useRef<MediaStream | null>(null);
  const descartar = useRef(false);
  const relogio = useRef<ReturnType<typeof setInterval> | null>(null);
  const soltar = () => { fluxo.current?.getTracks().forEach((t) => t.stop()); fluxo.current = null; if (relogio.current) clearInterval(relogio.current); relogio.current = null; };
  useEffect(() => { onGravando?.(gravando); }, [gravando]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { descartar.current = true; if (gravador.current?.state === "recording") gravador.current.stop(); soltar(); }, []);

  const iniciar = async () => {
    try { fluxo.current = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { toast.error("Não consegui acessar o microfone. Libere a permissão no navegador."); return; }
    const formato = FORMATOS.find((f) => MediaRecorder.isTypeSupported(f));
    const g = new MediaRecorder(fluxo.current, formato ? { mimeType: formato } : undefined);
    const pedacos: Blob[] = [];
    descartar.current = false;
    g.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data); };
    g.onstop = () => {
      soltar(); setGravando(false);
      if (descartar.current || !pedacos.length) return;
      const mime = (g.mimeType || formato || "audio/webm").split(";")[0];
      const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
      const h = new Date(), z = (n: number) => String(n).padStart(2, "0");
      onGravado(new File(pedacos, `audio-gravado-${z(h.getHours())}${z(h.getMinutes())}${z(h.getSeconds())}.${ext}`, { type: mime }));
    };
    gravador.current = g;
    g.start(250);
    setSeg(0); setGravando(true);
    relogio.current = setInterval(() => setSeg((s) => s + 1), 1000);
  };
  useEffect(() => { if (auto) void iniciar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!gravando) return <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5" disabled={disabled} onClick={() => void iniciar()}><Mic size={14} /> Gravar áudio</Button>;
  return (
    <div className="flex items-center gap-1.5" role="status" aria-label="Gravando áudio">
      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
      <span className="w-10 text-xs tabular-nums">{mmss(seg)}</span>
      <Button type="button" size="sm" className="h-8 gap-1.5 bg-red-600 text-white hover:bg-red-700" onClick={() => gravador.current?.stop()}><Square size={12} className="fill-current" /> Parar</Button>
      <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="Descartar gravação" onClick={() => { descartar.current = true; gravador.current?.stop(); }}><X size={14} /></Button>
    </div>
  );
}
