// Popup dos lembretes: aparece no horário (ou ao abrir o sistema, se o horário já passou) e trava o uso
// até "Entendi" (confirma todos os visíveis) ou "Adiar" (escolhe o tempo). Montado uma vez no layout autenticado.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BellRing, Clock } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { agruparPorHorario, avisosVisiveis, type Aviso, type Lembrete } from "@/lib/lembretes";
import { adiarAvisos, avisosPendentes, confirmarAvisos, gerarAvisos, listarLembretes } from "@/lib/lembretesApi";

const INTERVALO_MS = 60_000;
const MINUTOS_ADIAR = [5, 10, 15, 30];

const formatarHorario = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

export function PopupLembretes() {
  const [lembretes, setLembretes] = useState<Map<string, Lembrete>>(new Map());
  const [pendentes, setPendentes] = useState<Aviso[]>([]);
  const [agora, setAgora] = useState(() => new Date());
  const [minutos, setMinutos] = useState("10");
  const [ocupado, setOcupado] = useState(false);
  const vivo = useRef(true);

  const sincronizar = useCallback(async () => {
    // Com a aba escondida o navegador congela tudo; a checagem roda de novo quando ela volta
    if (document.visibilityState !== "visible") return;
    const momento = new Date();
    try {
      const lista = await listarLembretes();
      await gerarAvisos(lista, momento);
      const pend = await avisosPendentes(momento);
      if (!vivo.current) return;
      setLembretes(new Map(lista.map((l) => [l.id, l])));
      setPendentes(pend);
      setAgora(momento);
    } catch (e) {
      console.error("Lembretes: falha ao sincronizar", e);
    }
  }, []);

  useEffect(() => {
    vivo.current = true;
    void sincronizar();
    const id = window.setInterval(() => void sincronizar(), INTERVALO_MS);
    const aoVoltar = () => {
      if (document.visibilityState === "visible") void sincronizar();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      vivo.current = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [sincronizar]);

  const visiveis = useMemo(() => avisosVisiveis(pendentes, agora.toISOString()), [pendentes, agora]);
  const grupos = useMemo(() => agruparPorHorario(visiveis), [visiveis]);
  const ids = visiveis.map((a) => a.id);

  const confirmar = async () => {
    setOcupado(true);
    try {
      await confirmarAvisos(ids, new Date());
      setPendentes((p) => p.filter((a) => !ids.includes(a.id)));
    } catch {
      toast.error("Não consegui confirmar o lembrete. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  const adiar = async () => {
    setOcupado(true);
    try {
      await adiarAvisos(ids, Number(minutos), new Date());
      await sincronizar();
    } catch {
      toast.error("Não consegui adiar o lembrete. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  let animo = 0;
  return (
    <Dialog open={visiveis.length > 0}>
      <DialogContent
        className="max-w-md [&>button]:hidden duration-500 data-[state=open]:slide-in-from-bottom-8 data-[state=open]:zoom-in-90 data-[state=closed]:duration-300 data-[state=closed]:slide-out-to-bottom-8 data-[state=closed]:zoom-out-95"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BellRing size={18} className="text-primary" />
            {visiveis.length > 1 ? "Lembretes" : "Lembrete"}
          </DialogTitle>
          <DialogDescription>Confirme que viu para continuar usando o sistema.</DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-4 overflow-y-auto">
          {grupos.map((g) => (
            <section key={g.horario} className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Clock size={12} /> {formatarHorario(g.horario)}
              </p>
              <ul className="space-y-2">
                {g.avisos.map((a) => {
                  const l = lembretes.get(a.lembrete_id);
                  const atraso = animo++ * 70;
                  return (
                    <li
                      key={a.id}
                      className="rounded-lg border bg-muted/30 p-3 animate-in fade-in slide-in-from-bottom-2 duration-300 fill-mode-both"
                      style={{ animationDelay: `${atraso}ms` }}
                    >
                      <p className="font-medium">{l?.titulo ?? "Lembrete"}</p>
                      {l?.descricao && <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{l.descricao}</p>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
          <div className="flex items-center gap-2">
            <Select value={minutos} onValueChange={setMinutos}>
              <SelectTrigger className="h-9 w-[110px]" aria-label="Tempo do adiamento">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MINUTOS_ADIAR.map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    {m} min
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={adiar} disabled={ocupado || ids.length === 0}>
              Adiar
            </Button>
          </div>
          <Button onClick={confirmar} disabled={ocupado || ids.length === 0}>
            Entendi
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
