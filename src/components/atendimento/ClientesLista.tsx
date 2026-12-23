import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, CalendarClock, Eye, EyeOff, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DestinoEnvio } from "@/components/relatorios/DestinoEnvio";
import { AgendadasDialog } from "@/components/atendimento/AgendadasDialog";
import { formatarHorario } from "@/components/atendimento/CartaoSugestao";
import { listarAgendadas } from "@/lib/atendimentoApi";
import { useAgencias } from "@/lib/agencias";
import { useBusca } from "@/lib/useBusca";
import { supabase } from "@/integrations/supabase/client";
import { listarClientes, salvarDestino, type ClienteRel, type DestinoEnvio as Destino } from "@/lib/relatoriosApi";

const t = (nome: string) => supabase.from(nome as any) as any;
const msg = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível salvar.");

/** Clientes do Atendimento: ligar o grupo (ou contato) de cada um, ocultar e arquivar. Destinos e arquivar são os mesmos dos Relatórios; ocultos são só do Atendimento. */
export function ClientesLista({ onMudou }: { onMudou: () => void }) {
  const { agencias, meta } = useAgencias();
  const [clientes, setClientes] = useState<ClienteRel[]>([]);
  const [destinos, setDestinos] = useState<Record<string, Destino>>({});
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  const [agencia, setAgencia] = useState("Todas");
  const [filtro, setFiltro] = useState<"todos" | "sem" | "ocultos" | "agendadas">("todos");
  const [agend, setAgend] = useState<Record<string, string[]>>({}); // cliente_id -> horários (ISO) das mensagens ainda por sair
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [gerenciar, setGerenciar] = useState<{ ids: string[]; titulo: string } | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [arquivar, setArquivar] = useState<ClienteRel | null>(null);

  const carregar = useCallback(async () => {
    try {
      const [c, o, d, ag] = await Promise.all([listarClientes(), t("atendimento_ocultos").select("cliente_id"), t("relatorios_envio_destinos").select("cliente_id, jid, nome, tipo"), listarAgendadas()]);
      if (d.error) throw d.error;
      if (o.error) throw o.error;
      const horarios: Record<string, string[]> = {};
      for (const m of ag.mensagens) (horarios[m.cliente_id] ??= []).push(m.agendada_para);
      for (const r of ag.relatorios) for (const id of r.clientes ?? []) (horarios[id] ??= []).push(r.quando);
      for (const k in horarios) horarios[k].sort();
      setAgend(horarios);
      setClientes(c); setOcultos(new Set((o.data ?? []).map((r: any) => r.cliente_id)));
      setDestinos(Object.fromEntries((d.data ?? []).map((r: any) => [r.cliente_id, { jid: r.jid, nome: r.nome, tipo: r.tipo }])));
    } catch (e) { toast.error(msg(e)); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const agLabel = useCallback((c: ClienteRel) => meta(c.agencia)?.label ?? c.agencia, [meta]);
  const base = useMemo(() => clientes.filter((c) =>
    (agencia === "Todas" || agLabel(c) === agencia) &&
    (filtro === "todos" ? !ocultos.has(c.id) : filtro === "sem" ? !ocultos.has(c.id) && !destinos[c.id] : filtro === "agendadas" ? !!agend[c.id]?.length : ocultos.has(c.id)),
  ), [clientes, agencia, filtro, ocultos, destinos, agend, agLabel]);
  const lista = useBusca(base, busca, (c) => [c.nome]).itens;
  const nAgend = clientes.filter((c) => agend[c.id]?.length).length;
  const marcadosVisiveis = lista.filter((c) => marcados.has(c.id));
  const nSem = clientes.filter((c) => !ocultos.has(c.id) && !destinos[c.id]).length;

  const ligar = async (c: ClienteRel, d: Destino | null) => {
    try {
      await salvarDestino(c.id, d);
      setDestinos((p) => { const n = { ...p }; if (d) n[c.id] = d; else delete n[c.id]; return n; });
      toast.success(d ? `${c.nome} ligado a ${d.nome}` : `Destino de ${c.nome} removido`);
      onMudou();
    } catch (e) { toast.error(msg(e)); }
  };
  const ocultar = async (c: ClienteRel, v: boolean) => {
    try {
      const r = v ? await t("atendimento_ocultos").upsert({ cliente_id: c.id }) : await t("atendimento_ocultos").delete().eq("cliente_id", c.id);
      if (r.error) throw r.error;
      setOcultos((p) => { const n = new Set(p); if (v) n.add(c.id); else n.delete(c.id); return n; });
      onMudou();
    } catch (e) { toast.error(msg(e)); }
  };
  const confirmarArquivo = async () => {
    if (!arquivar) return;
    const { error } = await t("clientes").update({ arquivado: true }).eq("id", arquivar.id);
    if (error) { toast.error(error.message); return; }
    toast.success(`${arquivar.nome} arquivado`);
    setArquivar(null); await carregar(); onMudou();
  };

  const chip = (ativo: boolean) => `rounded-full border px-3 py-1 text-sm ${ativo ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-[260px]">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input placeholder="Buscar cliente..." className="h-9 pl-8 text-sm" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        {([["todos", "Visíveis"], ["sem", `Sem destino · ${nSem}`], ["agendadas", `Com mensagem agendada · ${nAgend}`], ["ocultos", `Ocultos · ${ocultos.size}`]] as const).map(([id, nome]) => (
          <button key={id} type="button" className={chip(filtro === id)} onClick={() => { setFiltro(id); setMarcados(new Set()); }}>{nome}</button>
        ))}
      </div>
      {filtro === "agendadas" && lista.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
          <label className="flex cursor-pointer items-center gap-2"><Checkbox checked={marcadosVisiveis.length === lista.length} onCheckedChange={(v) => setMarcados(v === true ? new Set(lista.map((c) => c.id)) : new Set())} aria-label="Marcar todos os clientes da lista" />Marcar todos</label>
          <span className="text-muted-foreground">{marcadosVisiveis.length} de {lista.length} clientes</span>
          <Button size="sm" className="ml-auto h-8 gap-1.5" disabled={!marcadosVisiveis.length} onClick={() => setGerenciar({ ids: marcadosVisiveis.map((c) => c.id), titulo: `Agendamentos de ${marcadosVisiveis.length} cliente${marcadosVisiveis.length > 1 ? "s" : ""}` })}><CalendarClock size={14} />Alterar ou cancelar marcados</Button>
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {["Todas", ...agencias.map((a) => a.label)].map((a) => <button key={a} type="button" className={chip(agencia === a)} onClick={() => setAgencia(a)}>{a}</button>)}
      </div>
      <ul className="divide-y rounded-lg border">
        {lista.map((c) => {
          const d = destinos[c.id];
          return (
            <li key={c.id} className="space-y-2 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {filtro === "agendadas" && <Checkbox checked={marcados.has(c.id)} onCheckedChange={(v) => setMarcados((p) => { const n = new Set(p); if (v === true) n.add(c.id); else n.delete(c.id); return n; })} aria-label={`Marcar ${c.nome}`} />}
                <span className="min-w-0 basis-full truncate text-sm font-medium sm:basis-0 sm:flex-1">{c.nome}</span>
                <span className="text-xs text-muted-foreground">{agLabel(c)}</span>
                {agend[c.id]?.length ? (
                  <button type="button" className="inline-flex max-w-full items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 hover:bg-amber-500/25 dark:text-amber-300" title="Alterar horário ou cancelar" onClick={() => setGerenciar({ ids: [c.id], titulo: `Agendamentos de ${c.nome}` })}>
                    <CalendarClock size={12} className="shrink-0" /><span className="truncate">Agendada: {formatarHorario(agend[c.id][0])}{agend[c.id].length > 1 ? ` (+${agend[c.id].length - 1})` : ""}</span>
                  </button>
                ) : null}
                {d ? <Badge variant="secondary" className="max-w-[220px] truncate">{d.tipo === "grupo" ? "Grupo" : "Contato"}: {d.nome}</Badge> : <Badge variant="outline" className="text-destructive">Sem destino</Badge>}
                <Button size="sm" variant="outline" className="h-8" onClick={() => setAberto(aberto === c.id ? null : c.id)}>{d ? "Trocar" : "Ligar grupo ou contato"}</Button>
                <Button size="icon" variant="ghost" className="h-8 w-8" title={ocultos.has(c.id) ? "Reexibir" : "Ocultar"} aria-label={ocultos.has(c.id) ? "Reexibir" : "Ocultar"} onClick={() => void ocultar(c, !ocultos.has(c.id))}>
                  {ocultos.has(c.id) ? <Eye size={15} /> : <EyeOff size={15} />}
                </Button>
                <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive" title="Arquivar cliente" aria-label="Arquivar cliente" onClick={() => setArquivar(c)}><Archive size={15} /></Button>
              </div>
              {aberto === c.id && <DestinoEnvio valor={d ?? null} onMudar={(x) => { void ligar(c, x); setAberto(null); }} />}
            </li>
          );
        })}
        {lista.length === 0 && <li className="p-4 text-sm text-muted-foreground">Nenhum cliente neste filtro.</li>}
      </ul>
      <AgendadasDialog clienteIds={gerenciar?.ids ?? null} titulo={gerenciar?.titulo ?? ""} onFechar={() => setGerenciar(null)} onMudou={() => { void carregar(); onMudou(); }} />
      <Dialog open={!!arquivar} onOpenChange={(v) => { if (!v) setArquivar(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Arquivar {arquivar?.nome}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">O cliente sai do sistema todo (Clientes, Relatórios, Atendimento). Dá para desarquivar na aba Clientes. Para só esconder aqui no Atendimento, use Ocultar.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setArquivar(null)}>Voltar</Button>
            <Button variant="destructive" onClick={() => void confirmarArquivo()}>Arquivar</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
