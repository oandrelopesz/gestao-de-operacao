import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarClock, Loader2, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { agendarEntrega, cancelarPassos, type Entrega } from "@/lib/entregas";
import { amanhaAs9, estadoDoPasso, podeCancelar } from "@/lib/entregasRegras";

const msg = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado.");

export function EnviarEntrega({ entrega, onMudou }: { entrega: Entrega; onMudou: () => void }) {
  const [quando, setQuando] = useState(amanhaAs9());
  const [ocupado, setOcupado] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [semDestino, setSemDestino] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => setSemDestino(false), [entrega.cliente_id]);

  if (!entrega.cliente_id) return null;
  const enviaveis = entrega.passos.filter((p) => ["rascunho", "falhou"].includes(estadoDoPasso(p)));
  const cancelaveis = entrega.passos.filter(podeCancelar);
  const emAndamento = entrega.passos.length - enviaveis.length;

  const agendar = async (data: Date | null) => {
    setOcupado(true);
    try {
      const r = await agendarEntrega(entrega.id, data);
      if (r.sem_destino) { setSemDestino(true); toast.warning("Este cliente não tem grupo ou contato ligado. Ligue na aba Atendimento, subaba Clientes."); }
      else { setSemDestino(false); toast.success(r.agendadas === 1 ? (data ? "1 passo agendado" : "Enviando…") : `${r.agendadas} passos ${data ? "agendados" : "enviando"}`); }
    } catch (e) { toast.error(msg(e)); }
    finally { setOcupado(false); onMudou(); }
  };
  const enviarAgora = () => {
    if (!confirmando) { setConfirmando(true); timer.current = setTimeout(() => setConfirmando(false), 4000); return; }
    clearTimeout(timer.current); setConfirmando(false);
    void agendar(null);
  };
  const agendarPara = () => {
    const d = new Date(quando);
    if (!quando || Number.isNaN(d.getTime()) || d.getTime() < Date.now() + 60_000) { toast.error("Escolha um horário futuro."); return; }
    void agendar(d);
  };
  const cancelarTudo = async () => {
    setOcupado(true);
    try { await cancelarPassos(cancelaveis.map((p) => p.id)); toast.success("Envio cancelado. Os passos voltaram a rascunho."); }
    catch (e) { toast.error(msg(e)); }
    finally { setOcupado(false); onMudou(); }
  };

  return (
    <div className="space-y-2 rounded-lg border p-3">
      {semDestino && (
        <p className="text-sm text-destructive">
          Este cliente não tem grupo ou contato ligado.{" "}
          <Link to="/atendimento" search={{ config: "clientes" }} className="underline">Ligar na aba Atendimento, subaba Clientes</Link>
        </p>
      )}
      {emAndamento > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{emAndamento} {emAndamento === 1 ? "passo agendado" : "passos agendados"}</span>
          {cancelaveis.length > 0 && (
            <Button variant="outline" size="sm" className="max-lg:h-10" disabled={ocupado} onClick={() => void cancelarTudo()}><X size={14} /> Cancelar tudo</Button>
          )}
        </div>
      )}
      {enviaveis.length > 0 && (
        <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
          <Button size="sm" className="max-lg:h-10" disabled={ocupado} variant={confirmando ? "destructive" : "default"} onClick={enviarAgora}>
            {ocupado ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} {confirmando ? "Confirmar envio ao cliente" : "Enviar agora"}
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <Input type="datetime-local" aria-label="Data e hora do envio (Brasília)" className="w-auto max-lg:h-10 max-lg:flex-1" value={quando} onChange={(e) => setQuando(e.target.value)} />
            <Button size="sm" variant="outline" className="max-lg:h-10" disabled={ocupado} onClick={agendarPara}><CalendarClock size={14} /> Agendar</Button>
            <Button size="sm" variant="ghost" className="max-lg:h-10" onClick={() => setQuando(amanhaAs9())}>Amanhã 9h</Button>
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Os passos saem na ordem da escada, com pausa entre eles. O que sai é apagado daqui.</p>
    </div>
  );
}
