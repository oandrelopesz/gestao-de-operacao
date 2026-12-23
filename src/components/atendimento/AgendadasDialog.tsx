import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Loader2, Paperclip, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cancelarAgendadas, listarAgendadas, reagendarSugestoes, type Agendada, type RelatorioAgendado } from "@/lib/atendimentoApi";
import { formatarHorario } from "@/components/atendimento/CartaoSugestao";
import { cn } from "@/lib/utils";

/** Valor de <input type="datetime-local"> para hoje (+dias) no horário h. */
export const diaH = (dias: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + dias); d.setHours(h, 0, 0, 0); const z = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:00`; };
export const ATALHOS: [string, number, number][] = [["Hoje 18h", 0, 18], ["Amanhã 8h", 1, 8], ["Amanhã 9h", 1, 9], ["Amanhã 14h", 1, 14]];
const msg = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado.");
const ehEntrega = (a: Agendada) => a.rodada.startsWith("entrega-");
const tipoDe = (a: Agendada) => (ehEntrega(a) ? "Entrega" : a.motivo === "Mensagem avulsa" ? "Avulsa" : a.motivo === "Resposta a alerta" ? "Resposta a alerta" : "Sugestão do Grok");
/** Só mensagem avulsa e resposta a alerta somem ao cancelar; sugestão do Grok volta a pendente. */
const voltaPendente = (a: Agendada) => !ehEntrega(a) && a.motivo !== "Mensagem avulsa" && a.motivo !== "Resposta a alerta";

/** Janela para mudar o horário ou cancelar as mensagens agendadas de um ou mais clientes. */
export function AgendadasDialog({ clienteIds, titulo, onFechar, onMudou }: { clienteIds: string[] | null; titulo: string; onFechar: () => void; onMudou: () => void }) {
  const [itens, setItens] = useState<Agendada[]>([]);
  const [relatorios, setRelatorios] = useState<RelatorioAgendado[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [quando, setQuando] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const chave = clienteIds?.join(",") ?? "";

  const carregar = useCallback(async (inicial: boolean) => {
    if (!clienteIds) return;
    setCarregando(true);
    try {
      const alvo = new Set(clienteIds);
      const r = await listarAgendadas();
      const m = r.mensagens.filter((x) => alvo.has(x.cliente_id));
      setItens(m);
      setRelatorios(r.relatorios.filter((x) => (x.clientes ?? []).some((id) => alvo.has(id))));
      setSel((p) => new Set(m.filter((x) => !ehEntrega(x) && (inicial || p.has(x.id))).map((x) => x.id)));
      if (!m.length && !inicial) onFechar();
    } catch (e) { toast.error(msg(e)); } finally { setCarregando(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  useEffect(() => { if (clienteIds) { setQuando(""); setConfirmando(false); void carregar(true); } }, [chave, carregar]); // eslint-disable-line react-hooks/exhaustive-deps

  const marcaveis = useMemo(() => itens.filter((x) => !ehEntrega(x)), [itens]);
  const escolhidas = marcaveis.filter((x) => sel.has(x.id));
  const nClientes = new Set(itens.map((x) => x.cliente_id)).size;
  const alternar = (id: string, v: boolean) => setSel((p) => { const n = new Set(p); if (v) n.add(id); else n.delete(id); return n; });
  const horariosDiferentes = new Set(escolhidas.map((x) => x.agendada_para)).size > 1;

  const terminou = async (feitas: number, pedidas: number, verbo: string) => {
    if (feitas < pedidas) toast.warning(`${feitas} de ${pedidas} ${verbo}. As outras já estavam saindo ou foram mudadas em outro lugar.`);
    else toast.success(`${feitas} ${feitas > 1 ? "mensagens" : "mensagem"} ${verbo}`);
    onMudou();
    await carregar(false);
  };
  const mudarHorario = async () => {
    const d = new Date(quando);
    if (!quando || Number.isNaN(d.getTime())) { toast.error("Escolha a nova data e hora."); return; }
    if (d.getTime() < Date.now() - 60_000) { toast.error("Esse horário já passou. Escolha uma data no futuro."); return; }
    setOcupado(true);
    try {
      const r = await reagendarSugestoes(escolhidas.map((x) => x.id), d);
      setQuando("");
      await terminou(r.reagendadas, escolhidas.length, r.reagendadas > 1 ? "reagendadas" : "reagendada");
    } catch (e) { toast.error(msg(e)); } finally { setOcupado(false); }
  };
  const cancelar = async () => {
    setOcupado(true);
    try {
      const n = await cancelarAgendadas(escolhidas.map((x) => x.id));
      setConfirmando(false);
      await terminou(n, escolhidas.length, n > 1 ? "canceladas" : "cancelada");
    } catch (e) { toast.error(msg(e)); } finally { setOcupado(false); }
  };
  const nGrok = escolhidas.filter(voltaPendente).length;
  const chip = (ativo: boolean) => `rounded-full border px-3 py-1 text-sm ${ativo ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`;

  return (
    <Dialog open={!!clienteIds} onOpenChange={(v) => { if (!v && !ocupado) onFechar(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><CalendarClock size={18} />{titulo}</DialogTitle></DialogHeader>
        {carregando && !itens.length ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</p> : (
          <>
            {marcaveis.length > 1 && (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex cursor-pointer items-center gap-2"><Checkbox checked={escolhidas.length === marcaveis.length} onCheckedChange={(v) => setSel(new Set(v === true ? marcaveis.map((x) => x.id) : []))} aria-label="Marcar todas" />Marcar todas</label>
                <span className="text-muted-foreground">{escolhidas.length} de {marcaveis.length} marcadas{nClientes > 1 ? ` · ${nClientes} clientes` : ""}</span>
              </div>
            )}
            <ul className="max-h-[40vh] space-y-1.5 overflow-y-auto">
              {itens.map((a) => {
                const entrega = ehEntrega(a);
                return (
                  <li key={a.id} className={cn("flex items-start gap-2 rounded-md border px-2.5 py-2 text-sm", entrega && "opacity-60")}>
                    <Checkbox className="mt-0.5" checked={sel.has(a.id)} disabled={entrega || ocupado} onCheckedChange={(v) => alternar(a.id, v === true)} aria-label={`Marcar mensagem de ${a.cliente}`} />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <span className="font-medium tabular-nums text-foreground">{formatarHorario(a.agendada_para)}</span>
                        <span>{tipoDe(a)}</span>
                        <span className="truncate">{a.cliente} · {a.chat_nome}</span>
                      </div>
                      <p className="line-clamp-2 break-words text-sm">{a.texto?.trim() || <span className="text-muted-foreground">(sem texto)</span>}</p>
                      {!!a.anexos?.length && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Paperclip size={12} />{a.anexos.length} arquivo{a.anexos.length > 1 ? "s" : ""}</p>}
                      {entrega && <p className="text-xs text-muted-foreground">Passo de entrega: mude ou cancele na aba Entregas pendentes.</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
            {relatorios.map((r) => (
              <p key={r.id} className="rounded-md bg-muted/50 px-2.5 py-2 text-xs text-muted-foreground">Relatório agendado para {formatarHorario(r.quando)} ({r.clientes?.length ?? 0} cliente{(r.clientes?.length ?? 0) === 1 ? "" : "s"}). Para mudar ou cancelar, use a aba Relatórios.</p>
            ))}
            {marcaveis.length > 0 && (
              <>
                <div className="space-y-2 rounded-md border p-3">
                  <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                    Novo horário
                    <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} disabled={ocupado} className="rounded-md border bg-background px-3 py-2 text-sm text-foreground" aria-label="Novo horário de envio" />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {ATALHOS.map(([nome, dias, h]) => <button key={nome} type="button" className={chip(quando === diaH(dias, h))} onClick={() => setQuando(diaH(dias, h))}>{nome}</button>)}
                  </div>
                  {escolhidas.length > 1 && horariosDiferentes && <p className="text-xs text-muted-foreground">As marcadas têm horários diferentes: a mais cedo vai para o novo horário e as outras mantêm a diferença entre elas.</p>}
                  <Button type="button" className="w-full" disabled={ocupado || !quando || !escolhidas.length} onClick={() => void mudarHorario()}>
                    {ocupado && !confirmando ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CalendarClock className="mr-1.5 h-4 w-4" />}Alterar horário{escolhidas.length ? ` (${escolhidas.length})` : ""}
                  </Button>
                </div>
                {!confirmando ? (
                  <Button type="button" variant="outline" className="w-full text-destructive hover:text-destructive" disabled={ocupado || !escolhidas.length} onClick={() => setConfirmando(true)}>
                    <Trash2 className="mr-1.5 h-4 w-4" />Cancelar mensagens{escolhidas.length ? ` (${escolhidas.length})` : ""}
                  </Button>
                ) : (
                  <div className="space-y-2 rounded-md border border-destructive/40 p-3">
                    <p className="text-sm">Cancelar {escolhidas.length} {escolhidas.length > 1 ? "mensagens" : "mensagem"}? Elas não serão enviadas.{nGrok > 0 ? ` ${nGrok} sugestão${nGrok > 1 ? "ões" : ""} do Grok volta${nGrok > 1 ? "m" : ""} para a aba Sugestões como pendente${nGrok > 1 ? "s" : ""}.` : ""}</p>
                    <div className="flex gap-2">
                      <Button type="button" variant="outline" className="flex-1" disabled={ocupado} onClick={() => setConfirmando(false)}>Voltar</Button>
                      <Button type="button" variant="destructive" className="flex-1" disabled={ocupado} onClick={() => void cancelar()}>
                        {ocupado ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Trash2 className="mr-1.5 h-4 w-4" />}Sim, cancelar
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
            {!itens.length && !relatorios.length && !carregando && <p className="text-sm text-muted-foreground">Nenhuma mensagem agendada.</p>}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
