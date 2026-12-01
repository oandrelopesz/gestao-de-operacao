import { useState } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { melhorarTextoSolto, resolverAlerta, responderAlerta, salvarSugestaoAlerta, type Alerta } from "@/lib/atendimentoApi";

const ICONE: Record<Alerta["tipo"], string> = { sem_resposta: "⏰", privado: "📩", pedido_spike: "🔷", pedido_alt: "🟣" };
const NOME: Record<Alerta["tipo"], string> = { sem_resposta: "Sem resposta", privado: "Privado", pedido_spike: "Pedido Spike", pedido_alt: "Pedido Alt" };
const TIPOS = Object.keys(NOME) as Alerta["tipo"][];
const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const dataHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function ha(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `há ${h}h${String(min % 60).padStart(2, "0")}` : `há ${Math.floor(h / 24)} d`;
}

function CartaoAlerta({ a, onMudou }: { a: Alerta; onMudou: () => void }) {
  const [texto, setTexto] = useState(a.sugestao ?? "");
  const [ocupado, setOcupado] = useState<"" | "enviar" | "ia">("");
  const msg = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado.");
  const gravar = async (t: string) => {
    if (t === (a.sugestao ?? "")) return;
    try { await salvarSugestaoAlerta(a.id, t); } catch (e) { toast.error(msg(e)); }
  };
  const melhorar = async () => {
    setOcupado("ia");
    try { const novo = await melhorarTextoSolto(texto); setTexto(novo); await salvarSugestaoAlerta(a.id, novo); avisoIA(texto, novo); } catch (e) { toast.error(msg(e)); } finally { setOcupado(""); }
  };
  const enviar = async () => {
    setOcupado("enviar");
    try { await responderAlerta(a.id, texto); toast.success("Resposta na fila de envio."); onMudou(); } catch (e) { toast.error(msg(e)); setOcupado(""); }
  };
  const resolver = async () => {
    try { await resolverAlerta(a.id); onMudou(); } catch (e) { toast.error(msg(e)); }
  };
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-lg border bg-card p-3">
      <div className="flex items-start gap-2">
        <span aria-hidden className="text-base leading-none">{ICONE[a.tipo]}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{a.cliente}</p>
          <p className="truncate text-xs text-muted-foreground">{a.chat_nome}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => void resolver()} title="Fecha o alerta sem enviar nada">Resolver</Button>
      </div>
      {a.ultima_msg_em && <p className="text-xs text-muted-foreground">Última mensagem às {hora.format(new Date(a.ultima_msg_em))} ({ha(a.ultima_msg_em)})</p>}
      {a.trecho && <p className="line-clamp-3 whitespace-pre-line text-sm">{a.trecho}</p>}
      <p className="mt-1 text-xs font-medium text-muted-foreground">Resposta sugerida</p>
      <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={() => void gravar(texto)} rows={4} className="resize-y text-sm" />
      {!a.jid && <p className="text-xs text-destructive">Sem destino: ligue o grupo ou contato deste cliente na subaba Clientes.</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!!ocupado || !texto.trim() || !a.jid} onClick={() => void enviar()}>
          {ocupado === "enviar" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Enviar
        </Button>
        <Button size="sm" variant="outline" disabled={!!ocupado || !texto.trim()} onClick={() => void melhorar()}>
          {ocupado === "ia" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />}Melhorar com IA
        </Button>
      </div>
    </div>
  );
}

const avisoIA = (antes: string, depois: string) => (depois.trim() === antes.trim() ? toast.info("A IA não achou o que mudar neste texto.") : toast.success("Texto melhorado. Revise antes de enviar."));
export function AlertasLista({ alertas, onMudou }: { alertas: Alerta[]; onMudou: () => void }) {
  const [tipo, setTipo] = useState<Alerta["tipo"] | "todos">("todos");
  const doTipo = (a: Alerta) => tipo === "todos" || a.tipo === tipo;
  const contar = (t: Alerta["tipo"]) => alertas.filter((a) => a.estado === "aberto" && a.tipo === t).length;
  const abertos = alertas.filter((a) => a.estado === "aberto" && doTipo(a));
  const resolvidos = alertas.filter((a) => a.estado === "resolvido" && doTipo(a));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {(["todos", ...TIPOS] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTipo(t)}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors", tipo === t ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground")}>
            {t === "todos" ? "Todos" : `${ICONE[t]} ${NOME[t]}`}<span className="tabular-nums opacity-70">{t === "todos" ? alertas.filter((a) => a.estado === "aberto").length : contar(t)}</span>
          </button>
        ))}
      </div>
      {abertos.length === 0 && <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">Nenhum alerta aberto.</p>}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {abertos.map((a) => <CartaoAlerta key={a.id} a={a} onMudou={onMudou} />)}
      </div>
      {resolvidos.length > 0 && (
        <details className="rounded-lg border bg-card p-3">
          <summary className="cursor-pointer text-sm font-medium">Resolvidos (7 dias) · {resolvidos.length}</summary>
          <ul className="mt-2 space-y-2">
            {resolvidos.map((a) => (
              <li key={a.id} className="text-sm">
                <span aria-hidden>{ICONE[a.tipo]} </span><span className="font-medium">{a.cliente}</span>
                <span className="text-muted-foreground"> · {a.chat_nome}{a.resolvido_em ? ` · resolvido por ${a.resolvido_por ?? "alguém"} em ${dataHora.format(new Date(a.resolvido_em))}` : ""}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
