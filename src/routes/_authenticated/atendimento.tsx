import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CalendarClock, CheckSquare, Headset, Loader2, Sparkles, Search, Send, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { MensagemBusca } from "@/components/MensagemBusca";
import { CartaoSugestao } from "@/components/atendimento/CartaoSugestao";
import { AlertasLista } from "@/components/atendimento/AlertasLista";
import { ClientesLista } from "@/components/atendimento/ClientesLista";
import { MensagensLista } from "@/components/atendimento/MensagensLista";
import { BotaoSincronizarGrupos } from "@/components/relatorios/DestinoEnvio";
import { useAgencias } from "@/lib/agencias";
import { useEstadoF5 } from "@/lib/estadoF5";
import { useBusca } from "@/lib/useBusca";
import { cn } from "@/lib/utils";
import { agendarSugestoes, descartar, listarAlertas, listarGrupos, listarSugestoes, melhorarTexto, type Alerta, type Sugestao } from "@/lib/atendimentoApi";

export const Route = createFileRoute("/_authenticated/atendimento")({
  validateSearch: (s: Record<string, unknown>): { config?: "clientes" } => ({ config: s.config === "clientes" ? "clientes" : undefined }),
  component: Atendimento,
});

type Filtro = "pendentes" | "agendadas" | "falharam" | "historico";
const FILTROS: { id: Filtro; nome: string; estados: Sugestao["estado"][] }[] = [
  { id: "pendentes", nome: "Pendentes", estados: ["pendente"] },
  { id: "agendadas", nome: "Agendadas", estados: ["agendada", "enviando"] },
  { id: "falharam", nome: "Falharam", estados: ["falhou"] },
  { id: "historico", nome: "Histórico", estados: ["enviada", "descartada", "substituida"] },
];
const msg = (e: unknown, padrao: string) => (e instanceof Error ? e.message : padrao);

function Atendimento() {
  const { agencias, meta } = useAgencias();
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [alertas, setAlertas] = useState<Alerta[]>([]);
  const [grupos, setGrupos] = useState<{ jid: string; nome: string }[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const [aba, setAba] = useEstadoF5<"sugestoes" | "mensagens" | "alertas" | "clientes">("aba", "sugestoes");
  // Atalho vindo do Admin (/atendimento?config=clientes): abre a subaba Clientes e limpa o parâmetro.
  const { config } = Route.useSearch();
  const irPara = useNavigate({ from: "/atendimento" });
  useEffect(() => {
    if (config !== "clientes") return;
    setAba("clientes");
    void irPara({ search: {}, replace: true });
  }, [config, setAba, irPara]);
  const [agencia, setAgencia] = useEstadoF5("agencia", "Todas");
  const [estado, setEstado] = useEstadoF5<Filtro>("estado", "pendentes");
  const [busca, setBusca] = useEstadoF5("busca", "");

  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [modoSelecao, setModoSelecao] = useState(false);
  const [agendandoIds, setAgendandoIds] = useState<string[] | null>(null);
  const [quando, setQuando] = useState("");
  const [paraDescartar, setParaDescartar] = useState<string[] | null>(null);
  const [paraIA, setParaIA] = useState<string[] | null>(null);
  const [pedidoIA, setPedidoIA] = useState("");
  const [progressoIA, setProgressoIA] = useState<{ feitas: number; total: number } | null>(null);

  // Só a recarga mais recente vale: uma antiga que chega depois (intervalo, voltar à aba) traria de volta o que acabou de ser descartado.
  const ultimaRecarga = useRef(0);
  const recarregar = useCallback(async () => {
    const minha = ++ultimaRecarga.current;
    try {
      const [s, a, g] = await Promise.all([listarSugestoes(), listarAlertas(), listarGrupos()]);
      if (minha !== ultimaRecarga.current) return;
      setSugestoes(s); setAlertas(a); setGrupos(g); setErro(null);
    } catch (e) { setErro(msg(e, "Não foi possível carregar.")); }
    finally { setCarregando(false); }
  }, []);

  const temEmAndamento = sugestoes.some((s) => s.estado === "agendada" || s.estado === "enviando");
  useEffect(() => {
    void recarregar();
    const aoVoltar = () => { if (document.visibilityState === "visible") void recarregar(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [recarregar]);
  useEffect(() => {
    const h = setInterval(() => { if (document.visibilityState === "visible") void recarregar(); }, temEmAndamento ? 15_000 : 60_000);
    return () => clearInterval(h);
  }, [recarregar, temEmAndamento]);

  // agência da sugestão: o texto pode ser o id ("effect") ou o nome ("Effect")
  const metaDe = useCallback((s: Sugestao) => meta(s.agencia) ?? agencias.find((a) => a.label.toLowerCase() === s.agencia.toLowerCase()), [meta, agencias]);
  const rotulo = useCallback((s: Sugestao) => metaDe(s)?.label ?? s.agencia, [metaDe]);

  const contagem = useMemo(() => {
    const c: Record<Filtro, number> = { pendentes: 0, agendadas: 0, falharam: 0, historico: 0 };
    for (const s of sugestoes) { const f = FILTROS.find((x) => x.estados.includes(s.estado)); if (f) c[f.id]++; }
    return c;
  }, [sugestoes]);
  const abertos = alertas.filter((a) => a.estado === "aberto").length;

  const base = useMemo(() => {
    const est = FILTROS.find((f) => f.id === estado)!.estados;
    return sugestoes.filter((s) => est.includes(s.estado) && (agencia === "Todas" || rotulo(s) === agencia));
  }, [sugestoes, estado, agencia, rotulo]);
  const resultado = useBusca(base, busca, (s) => [s.cliente, s.chat_nome, s.texto]);
  const visiveis = resultado.itens;

  const selecionaveis = visiveis.filter((s) => s.estado === "pendente" || s.estado === "falhou");
  const idsSel = sugestoes.filter((s) => selecionados.has(s.id)).map((s) => s.id);
  const selecaoAtiva = modoSelecao || idsSel.length > 0;
  const limparSelecao = useCallback(() => { setSelecionados(new Set()); setModoSelecao(false); }, []);
  const alternar = (id: string, v: boolean) => setSelecionados((p) => { const n = new Set(p); if (v) n.add(id); else n.delete(id); return n; });

  useEffect(() => {
    if (!selecaoAtiva) return;
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector('[role="dialog"], [role="alertdialog"]')) limparSelecao(); };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [selecaoAtiva, limparSelecao]);

  // Tira da lista as sem destino (e avisa quantas) e devolve só quem pode ir.
  const comDestino = (ids: string[]) => {
    const ok = ids.filter((id) => sugestoes.find((s) => s.id === id)?.jid);
    if (ok.length < ids.length) toast.warning(`${ids.length - ok.length} sem chat escolhido ficaram de fora`);
    return ok;
  };

  const enviar = async (ids: string[]) => {
    const ok = comDestino(ids);
    if (!ok.length) return;
    try {
      await agendarSugestoes(ok, null);
      toast.info(ok.length === 1 ? "Enviando…" : `${ok.length} enviando, com pausa de 20 a 60 s entre elas`);
      setSelecionados((p) => new Set([...p].filter((i) => !ok.includes(i))));
      void recarregar();
      setTimeout(() => void recarregar(), 3000);
    } catch (e) { toast.error(msg(e, "Não foi possível enviar.")); }
  };

  const abrirAgendar = (ids: string[]) => { const ok = comDestino(ids); if (ok.length) { setQuando(""); setAgendandoIds(ok); } };
  const confirmarAgendar = async () => {
    const t = new Date(quando).getTime();
    if (!t || t < Date.now() + 60_000) { toast.error("Escolha um horário futuro."); return; }
    if (!agendandoIds) return;
    try {
      await agendarSugestoes(agendandoIds, new Date(t));
      toast.success(agendandoIds.length === 1 ? "Mensagem agendada" : `${agendandoIds.length} mensagens agendadas`);
      setSelecionados((p) => new Set([...p].filter((i) => !agendandoIds.includes(i))));
      setAgendandoIds(null);
      void recarregar();
    } catch (e) { toast.error(msg(e, "Não foi possível agendar.")); }
  };
  const confirmarDescarte = async () => {
    if (!paraDescartar) return;
    try {
      await descartar(paraDescartar);
      toast.success(`${paraDescartar.length} ${paraDescartar.length === 1 ? "descartada" : "descartadas"}`);
      setSelecionados((p) => new Set([...p].filter((i) => !paraDescartar.includes(i))));
      setParaDescartar(null);
      void recarregar();
    } catch (e) { toast.error(msg(e, "Não foi possível descartar.")); }
  };

  // IA em massa: 3 por vez, uma chamada por mensagem (mesma trava de número da individual).
  const melhorarEmMassa = async () => {
    if (!paraIA) return;
    const ids = paraIA; let feitas = 0, falhas = 0, motivo = "";
    setProgressoIA({ feitas: 0, total: ids.length });
    const fila = [...ids];
    const trabalhador = async () => {
      for (let id = fila.shift(); id; id = fila.shift()) {
        try { await melhorarTexto(id, pedidoIA); } catch (e) { falhas++; motivo ||= msg(e, ""); }
        setProgressoIA({ feitas: ++feitas, total: ids.length });
      }
    };
    await Promise.all([trabalhador(), trabalhador(), trabalhador()]);
    setProgressoIA(null); setParaIA(null); setPedidoIA("");
    if (falhas) toast.warning(`${ids.length - falhas} melhoradas, ${falhas} falharam (ficaram como estavam)${motivo ? `: ${motivo}` : ""}`); else toast.success(`${ids.length} melhoradas. Revise antes de enviar.`);
    void recarregar();
  };

  const cartao = (s: Sugestao) => (
    <CartaoSugestao
      key={s.id} s={s} agencia={rotulo(s)} hexAgencia={metaDe(s)?.hex} grupos={grupos}
      selecionada={selecionados.has(s.id)} onSelecionar={(v) => alternar(s.id, v)}
      onMudou={() => void recarregar()} onEnviar={(id) => void enviar([id])} onAgendar={(id) => abrirAgendar([id])}
    />
  );
  const grade = (lista: Sugestao[]) => <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">{lista.map(cartao)}</div>;
  const effect = visiveis.filter((s) => s.etiqueta === "effect");
  const pessoais = visiveis.filter((s) => s.etiqueta !== "effect");

  const vazio = estado === "pendentes" ? "Nenhuma sugestão pendente. O Grok entrega entre 5h e 6h." : "Nenhuma sugestão neste filtro.";

  return (
    <div className={cn("space-y-5", selecaoAtiva && "pb-28 md:pb-20")}>
      <div className="flex flex-wrap items-start gap-3">
        <span className="mt-0.5 hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:flex"><Headset size={20} /></span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Atendimento</h1>
          <p className="text-sm text-muted-foreground">Mensagens sugeridas pelo Grok e alertas dos grupos de clientes</p>
        </div>
        <div className="ml-auto"><BotaoSincronizarGrupos onPronto={() => void recarregar()} /></div>
      </div>

      {erro && <p className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{erro}</p>}

      <div className="flex gap-1 overflow-x-auto border-b">
        {([["sugestoes", "Sugestões", contagem.pendentes], ["mensagens", "Mensagens", 0], ["alertas", "Alertas", abertos], ["clientes", "Clientes", 0]] as const).map(([id, nome, n]) => (
          <button key={id} type="button" onClick={() => setAba(id)}
            className={cn("-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium", aba === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {nome}
            {n > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] tabular-nums text-primary-foreground">{n}</span>}
          </button>
        ))}
      </div>

      {aba === "clientes" ? <ClientesLista onMudou={() => void recarregar()} /> : aba === "mensagens" ? <MensagensLista onMudou={() => void recarregar()} /> : aba === "alertas" ? (
        carregando ? <Skeleton className="h-24 rounded-xl" /> : <AlertasLista alertas={alertas} onMudou={() => void recarregar()} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full max-w-[260px]">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input placeholder="Buscar cliente, chat ou texto..." className="h-9 pl-8 text-sm" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <Button size="sm" variant={selecaoAtiva ? "default" : "outline"} className="h-9 gap-1.5" onClick={() => (selecaoAtiva ? limparSelecao() : setModoSelecao(true))}>
              <CheckSquare size={14} /> {selecaoAtiva ? "Sair da seleção" : "Selecionar"}
            </Button>
          </div>

          <div className="flex flex-wrap gap-1">
            {["Todas", ...agencias.map((a) => a.label)].map((a) => (
              <button key={a} type="button" onClick={() => setAgencia(a)} className={cn("rounded-full border px-3 py-1 text-sm", agencia === a ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{a}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTROS.map((f) => (
              <button key={f.id} type="button" onClick={() => setEstado(f.id)}
                className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors", estado === f.id ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground")}>
                {f.nome}<span className="tabular-nums opacity-70">{contagem[f.id]}</span>
              </button>
            ))}
          </div>

          {!carregando && resultado.modo === "parecidos" && <MensagemBusca resultado={resultado} />}
          {carregando ? (
            <div className="grid gap-3 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-48 rounded-lg" />)}</div>
          ) : visiveis.length === 0 ? (
            resultado.modo === "nenhum" ? <MensagemBusca resultado={resultado} className="rounded-lg border border-dashed p-6" /> : <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{vazio}</p>
          ) : agencia === "Todas" ? (
            <div className="space-y-6">
              {effect.length > 0 && <section className="space-y-2"><h2 className="text-sm font-semibold text-muted-foreground">Effect · {effect.length}</h2>{grade(effect)}</section>}
              {pessoais.length > 0 && <section className="space-y-2"><h2 className="text-sm font-semibold text-muted-foreground">Pessoais · {pessoais.length}</h2>{grade(pessoais)}</section>}
            </div>
          ) : grade(visiveis)}
        </>
      )}

      {aba === "sugestoes" && selecaoAtiva && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] md:bottom-5 md:left-1/2 md:right-auto md:w-[calc(100%-2rem)] md:max-w-3xl md:-translate-x-1/2 md:px-0 md:pb-0">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-popover px-3 py-2 shadow-xl">
            <span className="flex items-center gap-1.5 text-sm font-semibold">
              <CheckSquare size={15} className="text-primary" />
              {idsSel.length ? `${idsSel.length} ${idsSel.length === 1 ? "selecionada" : "selecionadas"}` : "Marque as sugestões"}
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {selecionaveis.length > 0 && (selecionaveis.some((s) => !selecionados.has(s.id)) ? (
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setSelecionados(new Set([...selecionados, ...selecionaveis.map((s) => s.id)]))}>Selecionar todas ({selecionaveis.length})</Button>
              ) : (
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setSelecionados(new Set())}>Limpar seleção</Button>
              ))}
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" disabled={!idsSel.length} onClick={() => { setPedidoIA(""); setParaIA(idsSel); }}><Sparkles size={13} /> Melhorar com IA</Button>
              <Button size="sm" className="h-8 gap-1.5 text-xs" disabled={!idsSel.length} onClick={() => void enviar(idsSel)}><Send size={13} /> Enviar selecionadas</Button>
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" disabled={!idsSel.length} onClick={() => abrirAgendar(idsSel)}><CalendarClock size={13} /> Agendar selecionadas</Button>
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs text-destructive hover:text-destructive" disabled={!idsSel.length} onClick={() => setParaDescartar(idsSel)}><Trash2 size={13} /> Descartar selecionadas</Button>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={limparSelecao} title="Sair da seleção (Esc)" aria-label="Sair da seleção"><X size={15} /></Button>
            </div>
          </div>
        </div>
      )}

      <Dialog open={!!agendandoIds} onOpenChange={(v) => { if (!v) setAgendandoIds(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Agendar {agendandoIds?.length === 1 ? "mensagem" : `${agendandoIds?.length ?? 0} mensagens`}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">No horário escolhido as mensagens saem uma a uma, com pausa de 20 a 60 s entre elas.</p>
          <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" aria-label="Data e hora do envio" />
          <Button type="button" onClick={() => void confirmarAgendar()}><CalendarClock className="mr-1.5 h-4 w-4" />Agendar</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={!!paraIA} onOpenChange={(v) => { if (!v && !progressoIA) setParaIA(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Melhorar {paraIA?.length} {paraIA?.length === 1 ? "mensagem" : "mensagens"} com IA</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">O texto de cada cartão é reescrito e fica para você revisar. Nada é enviado. Cada cartão tem Desfazer. A IA não inventa número: só usa os que estão no texto ou no seu pedido.</p>
          <Input value={pedidoIA} onChange={(e) => setPedidoIA(e.target.value)} placeholder="O que mudar em todas? (opcional)" aria-label="O que mudar em todas" disabled={!!progressoIA} />
          <Button type="button" disabled={!!progressoIA} onClick={() => void melhorarEmMassa()}>
            {progressoIA ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />{progressoIA.feitas} de {progressoIA.total}</> : <><Sparkles className="mr-1.5 h-4 w-4" />Melhorar</>}
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={!!paraDescartar} onOpenChange={(v) => { if (!v) setParaDescartar(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Descartar {paraDescartar?.length} {paraDescartar?.length === 1 ? "sugestão" : "sugestões"}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Elas saem da fila e vão para o histórico. Nada é enviado.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setParaDescartar(null)}>Voltar</Button>
            <Button variant="destructive" onClick={() => void confirmarDescarte()}>Descartar</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
