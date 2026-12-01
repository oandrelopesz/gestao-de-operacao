import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, CheckSquare, Eye, EyeOff, Loader2, Search, Send, Sparkles, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAgencias } from "@/lib/agencias";
import { useEstadoF5 } from "@/lib/estadoF5";
import { useBusca } from "@/lib/useBusca";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { enviarAvulsa, melhorarTextoSolto } from "@/lib/atendimentoApi";
import { listarClientes, type ClienteRel } from "@/lib/relatoriosApi";

const t = (nome: string) => supabase.from(nome as any) as any;
const msg = (e: unknown, padrao: string) => (e instanceof Error ? e.message : padrao);
type Destino = { jid: string; nome: string; tipo: string };
type Tipo = "todos" | "grupo" | "contato" | "sem";
const TIPOS: [Tipo, string][] = [["todos", "Todos"], ["grupo", "Grupos"], ["contato", "Contatos"], ["sem", "Sem destino"]];

/** Mensagem avulsa: escolhe clientes (grupo ou contato ligado a cada um), escreve, melhora com IA, envia já ou agenda. Sem precisar de sugestão do Grok. */
export function MensagensLista({ onMudou }: { onMudou: () => void }) {
  const { agencias, meta } = useAgencias();
  const [clientes, setClientes] = useState<ClienteRel[]>([]);
  const [destinos, setDestinos] = useState<Record<string, Destino>>({});
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useEstadoF5("msg_busca", "");
  const [agencia, setAgencia] = useEstadoF5("msg_agencia", "Todas");
  const [tipo, setTipo] = useEstadoF5<Tipo>("msg_tipo", "todos");
  const [verOcultos, setVerOcultos] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [rascunhos, setRascunhos] = useState<Record<string, string>>({});

  const [para, setPara] = useState<string[] | null>(null);
  const [texto, setTexto] = useState("");
  const [antesIA, setAntesIA] = useState<string | null>(null);
  const [pedidoIA, setPedidoIA] = useState("");
  const [melhorando, setMelhorando] = useState(false);
  const [quando, setQuando] = useState("");
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const [c, o, d] = await Promise.all([listarClientes(), t("atendimento_ocultos").select("cliente_id"), t("relatorios_envio_destinos").select("cliente_id, jid, nome, tipo")]);
      if (d.error) throw d.error;
      if (o.error) throw o.error;
      setClientes(c); setOcultos(new Set((o.data ?? []).map((r: any) => r.cliente_id)));
      setDestinos(Object.fromEntries((d.data ?? []).map((r: any) => [r.cliente_id, { jid: r.jid, nome: r.nome, tipo: r.tipo }])));
    } catch (e) { toast.error(msg(e, "Não foi possível carregar.")); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const agLabel = useCallback((c: ClienteRel) => meta(c.agencia)?.label ?? c.agencia, [meta]);
  const base = useMemo(() => clientes.filter((c) => {
    if (ocultos.has(c.id) !== verOcultos || (agencia !== "Todas" && agLabel(c) !== agencia)) return false;
    const d = destinos[c.id];
    return tipo === "todos" ? true : tipo === "sem" ? !d : d?.tipo === tipo;
  }), [clientes, ocultos, verOcultos, agencia, tipo, destinos, agLabel]);
  const lista = useBusca(base, busca, (c) => [c.nome, destinos[c.id]?.nome ?? ""]).itens;
  const enviaveis = lista.filter((c) => destinos[c.id]);
  const marcados = [...sel].filter((id) => destinos[id]);
  const alternar = (id: string, v: boolean) => setSel((p) => { const n = new Set(p); if (v) n.add(id); else n.delete(id); return n; });

  const ocultar = async (c: ClienteRel, v: boolean) => {
    try {
      const r = v ? await t("atendimento_ocultos").upsert({ cliente_id: c.id }) : await t("atendimento_ocultos").delete().eq("cliente_id", c.id);
      if (r.error) throw r.error;
      setOcultos((p) => { const n = new Set(p); if (v) n.add(c.id); else n.delete(c.id); return n; });
      setSel((p) => { const n = new Set(p); n.delete(c.id); return n; });
    } catch (e) { toast.error(msg(e, "Não foi possível ocultar.")); }
  };
  const abrir = (ids: string[], inicial = "") => { setTexto(inicial); setAntesIA(null); setPedidoIA(""); setQuando(""); setPara(ids); };
  const melhorar = async () => {
    if (!texto.trim()) { toast.error("Escreva a mensagem primeiro."); return; }
    setMelhorando(true);
    try { const novo = await melhorarTextoSolto(texto, pedidoIA); setAntesIA(texto); setTexto(novo); setPedidoIA(""); if (novo.trim() === texto.trim()) toast.info("A IA não achou o que mudar neste texto."); else toast.success("Texto melhorado. Use Desfazer se não gostar."); }
    catch (e) { toast.error(msg(e, "Não foi possível melhorar com a IA.")); }
    finally { setMelhorando(false); }
  };
  const enviar = async () => {
    if (!para || !texto.trim()) { toast.error("Escreva a mensagem."); return; }
    let data: Date | null = null;
    if (quando) {
      data = new Date(quando);
      if (!data.getTime() || data.getTime() < Date.now() + 60_000) { toast.error("Escolha um horário futuro."); return; }
    }
    setEnviando(true);
    try {
      const r = await enviarAvulsa(para, texto.trim(), data);
      if (r.sem_destino.length) toast.warning(`Sem destino, ficaram de fora: ${r.sem_destino.join(", ")}`);
      if (r.agendadas) toast.success(data ? `${r.agendadas} agendada${r.agendadas > 1 ? "s" : ""}` : r.agendadas === 1 ? "Enviando…" : `${r.agendadas} enviando, com pausa de 20 a 60 s entre elas`);
      setSel((p) => new Set([...p].filter((i) => !para.includes(i))));
      setRascunhos((p) => Object.fromEntries(Object.entries(p).filter(([i]) => !para.includes(i))));
      setPara(null); onMudou();
    } catch (e) { toast.error(msg(e, "Não foi possível enviar.")); }
    finally { setEnviando(false); }
  };

  const chip = (ativo: boolean) => cn("rounded-full border px-3 py-1 text-sm", ativo ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted");
  const nomes = para?.map((id) => clientes.find((c) => c.id === id)?.nome).filter(Boolean) as string[] | undefined;
  return (
    <div className={cn("space-y-3", marcados.length > 0 && "pb-28 md:pb-20")}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-[260px]">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input placeholder="Buscar cliente, grupo ou contato..." className="h-9 pl-8 text-sm" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        {TIPOS.map(([id, nome]) => <button key={id} type="button" className={chip(tipo === id)} onClick={() => setTipo(id)}>{nome}</button>)}
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={chip(verOcultos)} onClick={() => setVerOcultos(!verOcultos)}>Ocultos · {ocultos.size}</button>
        {["Todas", ...agencias.map((a) => a.label)].map((a) => <button key={a} type="button" className={chip(agencia === a)} onClick={() => setAgencia(a)}>{a}</button>)}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {lista.map((c) => {
          const d = destinos[c.id];
          const rascunho = rascunhos[c.id] ?? "";
          return (
            <div key={c.id} className="flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3">
              <div className="flex items-start gap-2">
                <Checkbox className="mt-0.5" checked={sel.has(c.id)} disabled={!d} onCheckedChange={(v) => alternar(c.id, v === true)} aria-label={`Selecionar ${c.nome}`} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.nome}</p>
                  <p className="truncate text-xs text-muted-foreground">{agLabel(c)}</p>
                </div>
                <Button size="icon" variant="ghost" className="-mr-1 -mt-1 h-7 w-7 shrink-0" title={ocultos.has(c.id) ? "Reexibir" : "Ocultar"} aria-label={ocultos.has(c.id) ? "Reexibir" : "Ocultar"} onClick={() => void ocultar(c, !ocultos.has(c.id))}>
                  {ocultos.has(c.id) ? <Eye size={14} /> : <EyeOff size={14} />}
                </Button>
              </div>
              {d ? <Badge variant="secondary" className="max-w-full justify-start truncate">{d.tipo === "grupo" ? "Grupo" : "Contato"}: {d.nome}</Badge> : <Badge variant="outline" className="max-w-full justify-start whitespace-normal text-destructive">Sem destino (ligue na subaba Clientes)</Badge>}
              <Textarea value={rascunho} disabled={!d} rows={3} className="resize-y text-sm" placeholder="Escreva a mensagem..." aria-label={`Mensagem para ${c.nome}`}
                onChange={(e) => setRascunhos((p) => ({ ...p, [c.id]: e.target.value }))} />
              <Button size="sm" variant="outline" className="h-8 gap-1.5 self-end" disabled={!d || !rascunho.trim()} onClick={() => abrir([c.id], rascunho)}><Send size={14} /> Enviar</Button>
            </div>
          );
        })}
        {lista.length === 0 && <p className="col-span-full rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Nenhum cliente neste filtro.</p>}
      </div>

      {marcados.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] md:bottom-5 md:left-1/2 md:right-auto md:w-[calc(100%-2rem)] md:max-w-3xl md:-translate-x-1/2 md:px-0 md:pb-0">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-popover px-3 py-2 shadow-xl">
            <span className="flex items-center gap-1.5 text-sm font-semibold"><CheckSquare size={15} className="text-primary" />{marcados.length} {marcados.length === 1 ? "selecionado" : "selecionados"}</span>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {enviaveis.some((c) => !sel.has(c.id)) ? (
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setSel(new Set([...sel, ...enviaveis.map((c) => c.id)]))}>Selecionar todos ({enviaveis.length})</Button>
              ) : (
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setSel(new Set())}>Limpar seleção</Button>
              )}
              <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => abrir(marcados)}><Send size={13} /> Escrever mensagem</Button>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setSel(new Set())} title="Limpar seleção" aria-label="Limpar seleção"><X size={15} /></Button>
            </div>
          </div>
        </div>
      )}
      {marcados.length === 0 && enviaveis.length > 0 && (
        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => setSel(new Set(enviaveis.map((c) => c.id)))}><CheckSquare size={13} /> Selecionar todos ({enviaveis.length})</Button>
      )}

      <Dialog open={!!para} onOpenChange={(v) => { if (!v && !enviando && !melhorando) setPara(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Mensagem para {para?.length} {para?.length === 1 ? "cliente" : "clientes"}</DialogTitle></DialogHeader>
          {nomes && <p className="line-clamp-2 text-xs text-muted-foreground">{nomes.join(", ")}</p>}
          <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={7} placeholder="Escreva a mensagem. Use @Nome para marcar alguém do grupo." aria-label="Texto da mensagem" />
          <div className="flex flex-wrap items-center gap-2">
            <Input value={pedidoIA} onChange={(e) => setPedidoIA(e.target.value)} placeholder="O que mudar? (opcional)" aria-label="O que a IA deve mudar" className="h-9 min-w-0 flex-1 basis-40 text-sm" disabled={melhorando} />
            <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5" disabled={melhorando || !texto.trim()} onClick={() => void melhorar()}>
              {melhorando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles size={14} />} Melhorar com IA
            </Button>
            {antesIA !== null && <Button type="button" size="sm" variant="ghost" className="h-9 gap-1.5" onClick={() => { setTexto(antesIA); setAntesIA(null); }}><Undo2 size={14} /> Desfazer</Button>}
          </div>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Agendar para (deixe vazio para enviar agora)
            <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm text-foreground" />
          </label>
          <p className="text-xs text-muted-foreground">As mensagens saem uma a uma, com pausa de 20 a 60 s entre elas. A IA não inventa número: só usa os que estão no texto ou no seu pedido.</p>
          <Button type="button" disabled={enviando || melhorando || !texto.trim()} onClick={() => void enviar()}>
            {enviando ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : quando ? <CalendarClock className="mr-1.5 h-4 w-4" /> : <Send className="mr-1.5 h-4 w-4" />}
            {quando ? "Agendar" : "Enviar agora"}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
