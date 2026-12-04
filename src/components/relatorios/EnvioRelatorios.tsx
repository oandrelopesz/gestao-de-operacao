import { useEffect, useMemo, useState } from "react";
import { useEstadoF5 } from "@/lib/estadoF5";
import { toast } from "sonner";
import { CalendarClock, Check, Copy, ListOrdered, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { agenciaBadgeStyle } from "@/lib/agencias";
import { cn } from "@/lib/utils";
import { addDias, segundaDe } from "@/lib/relatoriosPeriodo";
import { quando } from "@/components/relatorios/DetalheCliente";
import { SequenciaCliente } from "@/components/relatorios/SequenciaCliente";
import { SequenciaEnvio } from "@/components/relatorios/SequenciaEnvio";
import { agendarEnvio, cancelarAgendamento, clientesComDestino, enviarRelatorios, listarAgendamentos, listarSemanas, modosSequencia, resultadoEnvio, resumosComFalha, type AgendamentoEnvio, type ClienteRel, type GeradoRel, type ModoSequencia } from "@/lib/relatoriosApi";

// Pula o cabeçalho (título, datas, plataforma) e mostra o começo dos números.
const previa = (t: string) => t.split(/^[^\p{L}\p{N}\s]{5,}\s*$/mu)[1]?.trim() || t;

interface Props {
  clientes: ClienteRel[];
  gerados: Record<string, GeradoRel>;
  agencias: string[];
  agLabel: (c: ClienteRel) => string;
  hexDe: (agencia: string) => string | undefined;
}

// Relatórios gerados nas últimas 24 h (listarGerados). Só mostra; o envio pela Evolution entra na próxima etapa.
export function EnvioRelatorios({ clientes, gerados, agencias, agLabel, hexDe }: Props) {
  const [agencia, setAgencia] = useEstadoF5("envioAgencia", "Todas");
  const [abertoId, setAbertoId] = useEstadoF5("envioAberto", "");
  const aberto = useMemo(() => clientes.find((c) => c.id === abertoId) ?? null, [clientes, abertoId]);
  const setAberto = (c: ClienteRel | null) => setAbertoId(c?.id ?? "");
  const [copiado, setCopiado] = useState(false);
  const [sequencia, setSequencia] = useEstadoF5("envioSequencia", false);
  const [comDestino, setComDestino] = useState<Set<string> | null>(null);
  useEffect(() => { void clientesComDestino().then(setComDestino).catch(() => setComDestino(null)); }, []);
  const [modos, setModos] = useState<Map<string, ModoSequencia>>(new Map());
  const carregarModos = () => { void modosSequencia().then(setModos).catch(() => setModos(new Map())); };
  useEffect(carregarModos, []);
  const rotuloModo = (id: string) => ({ agencia: "mensagens da agência", propria: "mensagens próprias", nenhuma: "só o relatório" })[modos.get(id) ?? "agencia"];

  const [agendando, setAgendando] = useState(false);
  const [agendados, setAgendados] = useState<AgendamentoEnvio[]>([]);
  const [quandoAg, setQuandoAg] = useState("");
  const [falhasResumo, setFalhasResumo] = useState<string[]>([]);
  const recarregarAg = () => { void listarAgendamentos().then(setAgendados).catch(() => setAgendados([])); void resumosComFalha().then(setFalhasResumo).catch(() => setFalhasResumo([])); };
  useEffect(recarregarAg, []);
  // Quem entra no agendamento: filtro de agência atual, com destino e descrição preenchida nesta semana (a que o servidor usa).
  const agendar = async () => {
    const t = new Date(quandoAg).getTime();
    if (!t || t < Date.now() + 60_000) { toast.error("Escolha um horário futuro."); return; }
    const sem = await listarSemanas();
    const diaEnvio = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(t));
    const semana = segundaDe(addDias(diaEnvio, -1)); // o servidor usa a semana de ontem (dia do envio - 1)
    const ids = clientes
      .filter((c) => (agencia === "Todas" || agLabel(c) === agencia) && comDestino?.has(c.id) && (sem[c.id]?.sem_descricao || sem[c.id]?.descricao?.trim()) && sem[c.id].semana === semana)
      .map((c) => c.id);
    if (!ids.length) { toast.error("Nenhum cliente com destino e descrição da semana neste filtro."); return; }
    try { await agendarEnvio(new Date(t).toISOString(), ids); toast.success(`Agendado: ${ids.length} clientes`); setQuandoAg(""); setAgendando(false); recarregarAg(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível agendar."); }
  };

  const [enviando, setEnviando] = useState<Set<string>>(new Set());

  // Dispara o envio e acompanha o log até todos terem resultado (máx. 13 min, o lote do servidor leva até 10).
  const enviar = async (ids: string[]) => {
    const novos = ids.filter((i) => !enviando.has(i));
    if (!novos.length) return;
    const desde = new Date(Date.now() - 15000).toISOString(); // folga: relógio do navegador pode adiantar frente ao servidor
    setEnviando((s) => new Set([...s, ...novos]));
    const fim = (feitos: string[]) => setEnviando((s) => { const n = new Set(s); feitos.forEach((i) => n.delete(i)); return n; });
    try { await enviarRelatorios(novos); } catch (e) { fim(novos); toast.error(e instanceof Error ? e.message : "Falha ao enviar."); return; }
    toast.info(`Enviando ${novos.length} ${novos.length === 1 ? "relatório" : "relatórios"}...`);
    const nome = (id: string) => clientes.find((c) => c.id === id)?.nome ?? id;
    let falta = [...novos];
    for (let i = 0; i < 195 && falta.length; i++) {
      await new Promise((r) => setTimeout(r, 4000));
      const res = await resultadoEnvio(falta, desde).catch(() => ({}) as Record<string, { status: string; erro: string | null }>);
      for (const id of Object.keys(res)) {
        const { status, erro } = res[id];
        if (status === "enviado") toast.success(`${nome(id)}: enviado`);
        else toast.error(`${nome(id)}: ${status}${erro ? ` (${erro})` : ""}`);
      }
      falta = falta.filter((id) => !res[id]);
      fim(Object.keys(res));
    }
    fim(falta);
    if (falta.length) toast.warning(`Sem resposta de ${falta.length}. Veja o histórico de envios.`);
  };

  const lista = useMemo(
    () => clientes
      .filter((c) => gerados[c.id] && (agencia === "Todas" || agLabel(c) === agencia))
      .sort((a, b) => agencias.indexOf(agLabel(a)) - agencias.indexOf(agLabel(b)) || a.nome.localeCompare(b.nome)),
    [clientes, gerados, agencia, agLabel, agencias],
  );

  const copiar = async (texto: string, aviso = false) => {
    try { await navigator.clipboard.writeText(texto); if (aviso) toast.success("Copiado"); else { setCopiado(true); setTimeout(() => setCopiado(false), 1500); } }
    catch { toast.error("Não foi possível copiar. Selecione o texto e copie à mão."); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1">
        {["Todas", ...agencias].map((a) => (
          <button key={a} type="button" onClick={() => setAgencia(a)} className={cn("rounded-full border px-3 py-1 text-sm", agencia === a ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{a}</button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{lista.length} {lista.length === 1 ? "relatório" : "relatórios"} de hoje</span>
          <Button type="button" variant="outline" onClick={() => setSequencia(true)}>
            <ListOrdered className="mr-1.5 h-4 w-4" />Sequência
          </Button>
          <Button type="button" variant="outline" onClick={() => setAgendando(true)}>
            <CalendarClock className="mr-1.5 h-4 w-4" />Agendar{agendados.length ? ` (${agendados.length})` : ""}{falhasResumo.length ? " ⚠" : ""}
          </Button>
          <Button type="button" disabled={!lista.length || lista.every((c) => enviando.has(c.id))} onClick={() => void enviar(lista.map((c) => c.id))}>
            <Send className="mr-1.5 h-4 w-4" />Enviar todos
          </Button>
        </div>
      </div>

      {lista.length === 0 && <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">Nenhum relatório gerado nas últimas 24 h. Gere na aba Relatórios.</p>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {lista.map((c) => {
          const g = gerados[c.id];
          const hex = hexDe(agLabel(c));
          return (
            <div
              key={c.id} role="button" tabIndex={0} onClick={() => setAberto(c)}
              onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setAberto(c); } }}
              className="flex min-h-40 min-w-0 cursor-pointer flex-col gap-2 rounded-lg border bg-card p-3 text-left hover:brightness-110"
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: hex ?? "currentColor" }} />
                    <span className="min-w-0 truncate font-medium">{c.nome}</span>
                  </div>
                  <span className="mt-1 inline-block rounded border px-1.5 text-[10px]" style={agenciaBadgeStyle(hex)}>{agLabel(c)}</span>
                </div>
                <div className="flex shrink-0 gap-1" onClick={(e) => e.stopPropagation()}>
                  <Button type="button" size="icon" variant="outline" className="h-8 w-8" title="Copiar" aria-label={`Copiar relatório de ${c.nome}`} onClick={() => void copiar(g.texto, true)}>
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button type="button" size="icon" className="h-8 w-8" disabled={enviando.has(c.id)} title="Enviar por WhatsApp" onClick={() => void enviar([c.id])} aria-label={`Enviar relatório de ${c.nome}`}>
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="line-clamp-5 whitespace-pre-line text-xs text-muted-foreground">{previa(g.texto)}</p>
              <div className="mt-auto flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                <span>gerado {quando(g.criado_em)} · {rotuloModo(c.id)}</span>
                {comDestino && !comDestino.has(c.id) && <span className="rounded border border-amber-500/40 px-1.5 text-amber-600 dark:text-amber-400" title="Escolha o grupo em Configurações do cliente">Sem grupo</span>}
              </div>
            </div>
          );
        })}
      </div>

      <SequenciaEnvio aberto={sequencia} onFechar={() => setSequencia(false)} clientes={clientes} agencias={agencias} agLabel={agLabel} agenciaInicial={agencia} />

      <Dialog open={!!aberto} onOpenChange={(v) => { if (!v) setAberto(null); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          {aberto && gerados[aberto.id] && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  {aberto.nome}
                  <span className="rounded border px-1.5 text-[10px] font-normal" style={agenciaBadgeStyle(hexDe(agLabel(aberto)))}>{agLabel(aberto)}</span>
                </DialogTitle>
              </DialogHeader>
              <pre className="max-h-[40vh] overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-3 font-sans text-sm">{gerados[aberto.id].texto}</pre>
              <SequenciaCliente key={aberto.id} clienteId={aberto.id} agencia={agLabel(aberto)} modoInicial={modos.get(aberto.id) ?? "agencia"} temDestino={!!comDestino?.has(aberto.id)} onSalvo={carregarModos} />
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={() => void copiar(gerados[aberto.id].texto)}>
                  {copiado ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />}{copiado ? "Copiado" : "Copiar"}
                </Button>
                <Button disabled={enviando.has(aberto.id)} onClick={() => void enviar([aberto.id])}>
                  <Send className="mr-1.5 h-4 w-4" />Enviar por WhatsApp
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={agendando} onOpenChange={setAgendando}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Agendar envio</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            No horário, o sistema atualiza os números (7 dias até ontem), a IA adapta as recomendações e envia para {agencia === "Todas" ? "todos os clientes" : `os clientes de ${agencia}`} com destino e descrição da semana. Ninguém é pulado por causa dos números.
          </p>
          <input type="datetime-local" value={quandoAg} onChange={(e) => setQuandoAg(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" aria-label="Data e hora do envio" />
          <Button type="button" onClick={() => void agendar()}><CalendarClock className="mr-1.5 h-4 w-4" />Agendar</Button>
          {falhasResumo.length > 0 && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">Resumo do envio com problema: {falhasResumo.join(" | ")}</p>
          )}
          {agendados.length > 0 && (
            <ul className="space-y-1 border-t pt-3 text-sm">
              {agendados.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2">
                  <span>{new Date(a.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {a.clientes.length} clientes{a.estado === "rodando" ? " · enviando" : ""}</span>
                  {a.estado === "agendado" && <Button type="button" size="sm" variant="ghost" onClick={() => void cancelarAgendamento(a.id).then(recarregarAg)}>Cancelar</Button>}
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
