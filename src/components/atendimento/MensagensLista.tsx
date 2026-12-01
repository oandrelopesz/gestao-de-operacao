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
import { formatarHorario } from "@/components/atendimento/CartaoSugestao";
import { listarClientes, type ClienteRel } from "@/lib/relatoriosApi";

/** Valor de <input type="datetime-local"> para hoje (+dias) no horário h. */
const diaH = (dias: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + dias); d.setHours(h, 0, 0, 0); const z = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:00`; };
const ATALHOS: [string, number, number][] = [["Hoje 18h", 0, 18], ["Amanhã 8h", 1, 8], ["Amanhã 9h", 1, 9], ["Amanhã 14h", 1, 14]];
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
  const [agendadas, setAgendadas] = useState<Record<string, string[]>>({}); // cliente_id -> horários (ISO) das mensagens ainda por sair
  const [rascunhos, setRascunhos] = useState<Record<string, string>>({});

  const [para, setPara] = useState<string[] | null>(null);
  const [texto, setTexto] = useState("");
  const [antesIA, setAntesIA] = useState<string | null>(null);
  const [pedidoIA, setPedidoIA] = useState("");
  const [melhorando, setMelhorando] = useState(false);
  const [quando, setQuando] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [porCliente, setPorCliente] = useState(false); // true: cada cliente leva o próprio rascunho

  const carregar = useCallback(async () => {
    try {
      const [c, o, d, a] = await Promise.all([listarClientes(), t("atendimento_ocultos").select("cliente_id"), t("relatorios_envio_destinos").select("cliente_id, jid, nome, tipo"), t("atendimento_sugestoes").select("cliente_id, agendada_para").eq("estado", "agendada").not("cliente_id", "is", null).not("agendada_para", "is", null).order("agendada_para")]);
      if (d.error) throw d.error;
      if (o.error) throw o.error;
      if (a.error) throw a.error;
      const ag: Record<string, string[]> = {};
      for (const r of a.data ?? []) (ag[r.cliente_id] ??= []).push(r.agendada_para);
      setAgendadas(ag);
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
  const comRascunho = marcados.filter((id) => (rascunhos[id] ?? "").trim());
  const alternar = (id: string, v: boolean) => setSel((p) => { const n = new Set(p); if (v) n.add(id); else n.delete(id); return n; });

  const ocultar = async (c: ClienteRel, v: boolean) => {
    try {
      const r = v ? await t("atendimento_ocultos").upsert({ cliente_id: c.id }) : await t("atendimento_ocultos").delete().eq("cliente_id", c.id);
      if (r.error) throw r.error;
      setOcultos((p) => { const n = new Set(p); if (v) n.add(c.id); else n.delete(c.id); return n; });
      setSel((p) => { const n = new Set(p); n.delete(c.id); return n; });
    } catch (e) { toast.error(msg(e, "Não foi possível ocultar.")); }
  };
  const abrir = (ids: string[], inicial = "", agendar = false, individual = false) => { setTexto(inicial); setAntesIA(null); setPedidoIA(""); setQuando(agendar ? diaH(1, 9) : ""); setPorCliente(individual); setPara(ids); };
  const melhorar = async () => {
    if (!texto.trim()) { toast.error("Escreva a mensagem primeiro."); return; }
    setMelhorando(true);
    try { const novo = await melhorarTextoSolto(texto, pedidoIA); setAntesIA(texto); setTexto(novo); setPedidoIA(""); if (novo.trim() === texto.trim()) toast.info("A IA não achou o que mudar neste texto."); else toast.success("Texto melhorado. Use Desfazer se não gostar."); }
    catch (e) { toast.error(msg(e, "Não foi possível melhorar com a IA.")); }
    finally { setMelhorando(false); }
  };
  const enviar = async (agendar: boolean) => {
    if (!para || (!porCliente && !texto.trim())) { toast.error("Escreva a mensagem."); return; }
    let data: Date | null = null;
    if (agendar) {
      data = quando ? new Date(quando) : null;
      if (!data || !data.getTime() || data.getTime() < Date.now() + 60_000) { toast.error("Escolha um horário futuro."); return; }
    }
    setEnviando(true);
    try {
      const r = { agendadas: 0, sem_destino: [] as string[] };
      if (porCliente) {
        for (const id of para) {
          const x = (rascunhos[id] ?? "").trim();
          if (!x) continue;
          const u = await enviarAvulsa([id], x, data);
          r.agendadas += u.agendadas; r.sem_destino.push(...u.sem_destino);
        }
      } else {
        const u = await enviarAvulsa(para, texto.trim(), data);
        r.agendadas = u.agendadas; r.sem_destino = u.sem_destino;
      }
      if (r.sem_destino.length) toast.warning(`Sem destino, ficaram de fora: ${r.sem_destino.join(", ")}`);
      const quandoTxt = data ? ` para ${data.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "";
      if (r.agendadas) toast.success(data ? `${r.agendadas} agendada${r.agendadas > 1 ? "s" : ""}${quandoTxt}` : r.agendadas === 1 ? "Enviando…" : `${r.agendadas} enviando, com pausa de 20 a 60 s entre elas`);
      setSel((p) => new Set([...p].filter((i) => !para.includes(i))));
      setRascunhos((p) => Object.fromEntries(Object.entries(p).filter(([i]) => !para.includes(i))));
      setPara(null); onMudou(); void carregar();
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
              {agendadas[c.id]?.length ? <Badge className="max-w-full justify-start gap-1 truncate border-amber-500/40 bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300" title={agendadas[c.id].map(formatarHorario).join(" · ")}><CalendarClock size={12} className="shrink-0" /><span className="truncate">Mensagem agendada: {formatarHorario(agendadas[c.id][0])}{agendadas[c.id].length > 1 ? ` (+${agendadas[c.id].length - 1})` : ""}</span></Badge> : null}
              {d ? <Badge variant="secondary" className="max-w-full justify-start truncate">{d.tipo === "grupo" ? "Grupo" : "Contato"}: {d.nome}</Badge> : <Badge variant="outline" className="max-w-full justify-start whitespace-normal text-destructive">Sem destino (ligue na subaba Clientes)</Badge>}
              <Textarea value={rascunho} disabled={!d} rows={3} className="resize-y text-sm" placeholder="Escreva a mensagem..." aria-label={`Mensagem para ${c.nome}`}
                onChange={(e) => setRascunhos((p) => ({ ...p, [c.id]: e.target.value }))} />
              <div className="flex flex-wrap justify-end gap-1.5">
                <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={!d || !rascunho.trim()} onClick={() => abrir([c.id], rascunho, true)}><CalendarClock size={14} /> Agendar</Button>
                <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={!d || !rascunho.trim()} onClick={() => abrir([c.id], rascunho)}><Send size={14} /> Enviar</Button>
              </div>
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
              {comRascunho.length > 0 && <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => abrir(comRascunho, "", true, true)}><CalendarClock size={13} /> Agendar rascunhos ({comRascunho.length})</Button>}
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => abrir(marcados, "", true)}><CalendarClock size={13} /> Agendar mesma mensagem</Button>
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
          <DialogHeader><DialogTitle>{porCliente ? "Rascunhos para" : "Mensagem para"} {para?.length} {para?.length === 1 ? "cliente" : "clientes"}</DialogTitle></DialogHeader>
          {nomes && <p className="line-clamp-2 text-xs text-muted-foreground">{nomes.join(", ")}</p>}
          {porCliente ? (
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 text-xs">
              {para?.map((id) => <li key={id} className="truncate"><span className="font-medium">{clientes.find((c) => c.id === id)?.nome}</span>: <span className="text-muted-foreground">{(rascunhos[id] ?? "").trim()}</span></li>)}
            </ul>
          ) : (<>
            <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={7} placeholder="Escreva a mensagem. Use @Nome para marcar alguém do grupo." aria-label="Texto da mensagem" />
            <div className="flex flex-wrap items-center gap-2">
              <Input value={pedidoIA} onChange={(e) => setPedidoIA(e.target.value)} placeholder="O que mudar? (opcional)" aria-label="O que a IA deve mudar" className="h-9 min-w-0 flex-1 basis-40 text-sm" disabled={melhorando} />
              <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5" disabled={melhorando || !texto.trim()} onClick={() => void melhorar()}>
                {melhorando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles size={14} />} Melhorar com IA
              </Button>
              {antesIA !== null && <Button type="button" size="sm" variant="ghost" className="h-9 gap-1.5" onClick={() => { setTexto(antesIA); setAntesIA(null); }}><Undo2 size={14} /> Desfazer</Button>}
            </div>
          </>)}
          <div className="space-y-2 rounded-md border p-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Agendar para
              <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm text-foreground" aria-label="Data e hora do envio" />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ATALHOS.map(([nome, dias, h]) => <button key={nome} type="button" className={chip(quando === diaH(dias, h))} onClick={() => setQuando(diaH(dias, h))}>{nome}</button>)}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">As mensagens saem uma a uma, com pausa de 20 a 60 s entre elas, no horário marcado. A IA não inventa número: só usa os que estão no texto ou no seu pedido.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="flex-1" disabled={enviando || melhorando || !quando || (!porCliente && !texto.trim())} onClick={() => void enviar(true)}>
              {enviando ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CalendarClock className="mr-1.5 h-4 w-4" />} Agendar
            </Button>
            <Button type="button" variant="outline" className="flex-1" disabled={enviando || melhorando || (!porCliente && !texto.trim())} onClick={() => void enviar(false)}>
              <Send className="mr-1.5 h-4 w-4" /> Enviar agora
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
