import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { BarChart3, BookOpen, FileBarChart, EyeOff, FileText, ListChecks, Pencil, Plug, Plus, RefreshCw, Search, Settings, Sparkles, Clock, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DetalheCliente, argsDoCliente, buscarLinhas, quando } from "@/components/relatorios/DetalheCliente";
import { ConectarContasDialog } from "@/components/relatorios/ConectarContasDialog";
import { ConfigCliente } from "@/components/relatorios/ConfigCliente";
import { EnvioRelatorios } from "@/components/relatorios/EnvioRelatorios";
import { ImportarCsvDialog } from "@/components/relatorios/ImportarCsvDialog";
import { Logo } from "@/components/relatorios/Logo";
import { MetricasDialog } from "@/components/relatorios/MetricasDialog";
import { PromptContaDialog } from "@/components/relatorios/PromptContaDialog";
import { PeriodoBarra, periodoAtualizado, periodoInicial, type PeriodoEstado } from "@/components/relatorios/PeriodoBarra";
import { SemanaDialog, descricaoValida } from "@/components/relatorios/SemanaDialog";
import { VisibilidadeDialog } from "@/components/relatorios/VisibilidadeDialog";
import { agenciaBadgeStyle, useAgencias } from "@/lib/agencias";
import { REDES } from "@/lib/relatoriosCalculo";
import {
  atualizarContasMeta, enfileirarGravacoes, listarGravacoes, sincronizarMeta, listarClientes, listarContas, listarGerados, listarOcultos, listarSemanas, listarTemplates, listarUso, salvarGerado, salvarSemana, ultimoEnvioGoogle,
  type ClienteRel, type ContaRel, type GeradoRel, type GravacaoRel, type SemanaRel, type TemplateRel, type UsoRel,
} from "@/lib/relatoriosApi";
import { gerarRelatorio, marcaNumeros } from "@/lib/relatoriosFormato";
import { montarEntrada } from "@/lib/relatoriosMontar";
import { montarNotas } from "@/lib/relatoriosNota";
import { comparativo, hojeSP, segundaDe } from "@/lib/relatoriosPeriodo";
import { cn } from "@/lib/utils";
import { useEstadoF5 } from "@/lib/estadoF5";

export const Route = createFileRoute("/_authenticated/relatorios")({
  validateSearch: (s: Record<string, unknown>): { config?: "metricas" | "ocultar" } => ({
    config: s.config === "metricas" || s.config === "ocultar" ? s.config : undefined,
  }),
  component: RelatoriosPage,
});

const SEM_OCULTOS = { clientes: new Set<string>(), agencias: new Set<string>(), desativados: new Set<string>() };
const ORDENS = {
  agencia: "Por agência",
  alfa: "Ordem alfabética",
  qtd: "Mais plataformas ativas",
  google: "Google primeiro",
  meta: "Meta primeiro",
  multi: "Multiplataforma primeiro",
} as const;

function RelatoriosPage() {
  const { meta, agencias } = useAgencias();
  const [clientes, setClientes] = useState<ClienteRel[]>([]);
  const [contas, setContas] = useState<ContaRel[]>([]);
  const [templates, setTemplates] = useState<TemplateRel[]>([]);
  const [uso, setUso] = useState<UsoRel>({});
  const [semanas, setSemanas] = useState<Record<string, SemanaRel>>({});
  const [ocultos, setOcultos] = useState(SEM_OCULTOS);
  const [gerados, setGerados] = useState<Record<string, GeradoRel>>({});
  const [gravacoes, setGravacoes] = useState<GravacaoRel[]>([]);
  const [gravando, setGravando] = useState(false);
  const [ultimoEnvio, setUltimoEnvio] = useState<string | null>(null);
  const [carregou, setCarregou] = useState(false);
  const [aba, setAba] = useEstadoF5<"relatorios" | "envio">("aba", "relatorios");

  const [periodo, setPeriodo] = useEstadoF5<PeriodoEstado>("periodo", periodoInicial, periodoAtualizado);
  const [agencia, setAgencia] = useEstadoF5("agencia", "Todas");
  const [busca, setBusca] = useEstadoF5("busca", "");
  const [ordem, setOrdem] = useEstadoF5<keyof typeof ORDENS>("ordem", "agencia");
  const [sel, setSel] = useEstadoF5("cliente", "");
  const [dlgSemana, setDlgSemana] = useState(false);
  const [dlgConfig, setDlgConfig] = useState(false);
  const [dlgVis, setDlgVis] = useState(false);
  const [dlgMet, setDlgMet] = useState(false);
  // Atalho vindo do Admin (/relatorios?config=metricas|ocultar): abre o diálogo quando os dados já carregaram e limpa o parâmetro.
  const { config } = Route.useSearch();
  const irPara = useNavigate({ from: "/relatorios" });
  useEffect(() => {
    if (!config || !carregou) return;
    if (config === "metricas") setDlgMet(true); else setDlgVis(true);
    void irPara({ search: {}, replace: true });
  }, [config, carregou, irPara]);
  const [dlgConta, setDlgConta] = useState(false);
  const [dlgLista, setDlgLista] = useState(false);
  const [cfgMassa, setCfgMassa] = useState<ClienteRel | null>(null);
  const [importando, setImportando] = useState<{ rede: "meta" | "tiktok"; conta: ContaRel } | null>(null);
  const [versaoDados, setVersaoDados] = useState(0);
  const [versaoSemana, setVersaoSemana] = useState(0);
  const [gerando, setGerando] = useState(false);
  // No desktop a página não rola: a grade ocupa só o que sobra da janela e cada coluna rola por dentro.
  const grade = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const ajustar = () => {
      const el = grade.current;
      if (!el) return;
      if (window.innerWidth < 1024) { el.style.height = ""; return; }
      el.style.height = `${Math.max(420, window.innerHeight - el.getBoundingClientRect().top - 32)}px`; // 32 = padding inferior (lg:p-8)
    };
    ajustar();
    const ro = new ResizeObserver(ajustar);
    ro.observe(document.body);
    window.addEventListener("resize", ajustar);
    return () => { ro.disconnect(); window.removeEventListener("resize", ajustar); };
  });

  const recarregar = useCallback(async () => {
    try {
      const [cl, co, tp, us, se, oc, ge, ue, gr] = await Promise.all([
        listarClientes(), listarContas(), listarTemplates(), listarUso(), listarSemanas(), listarOcultos(), listarGerados(), ultimoEnvioGoogle(), listarGravacoes(),
      ]);
      setClientes(cl); setContas(co); setTemplates(tp); setUso(us); setSemanas(se); setOcultos(oc); setGerados(ge); setUltimoEnvio(ue); setGravacoes(gr);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível carregar os relatórios.");
    } finally { setCarregou(true); }
  }, []);
  const [sincronizando, setSincronizando] = useState(false);
  const sincronizar = async () => {
    setSincronizando(true);
    try {
      const r = await sincronizarMeta([[periodo.ini, periodo.fim], [compIni, compFim]]);
      await recarregar();
      if (r.erros.length) toast.error(`Meta e TikTok: ${r.erros.length} com erro. ${r.erros.join(" | ")}`, { duration: 15000 });
      else if (r.divergentes.length) toast.error(`Meta e TikTok sincronizadas. Diferença contra o total do período da Meta (a Meta às vezes tira 1 do total por pessoa repetida em dois dias): ${r.divergentes.join(" | ")}`, { duration: 15000 });
      else toast.success(`Meta e TikTok sincronizadas: ${r.contas} ${r.contas === 1 ? "conta" : "contas"}, ${r.linhas} linhas, Meta conferida, tudo batendo.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível sincronizar."); }
    finally { setSincronizando(false); }
  };
  useEffect(() => { void recarregar().then(() => atualizarContasMeta()).then(() => recarregar()); }, [recarregar]);

  const agLabel = useCallback((c: ClienteRel) => meta(c.agencia)?.label ?? c.agencia, [meta]);
  const [compIni, compFim] = comparativo(periodo.ini, periodo.fim, periodo.modo, periodo.custom);
  const per = { ini: periodo.ini, fim: periodo.fim, compIni, compFim };
  const semanaRef = segundaDe(periodo.fim);

  const visiveis = useMemo(() => clientes.filter((c) => !ocultos.clientes.has(c.id) && !ocultos.agencias.has(agLabel(c))), [clientes, ocultos, agLabel]);
  const nomesAgencias = agencias.map((a) => a.label);
  const agenciasVisiveis = nomesAgencias.filter((a) => !ocultos.agencias.has(a));
  const posAg = (c: ClienteRel) => { const i = nomesAgencias.indexOf(agLabel(c)); return i < 0 ? 999 : i; };
  const redesDe = (id: string) => REDES.filter((r) => contas.some((x) => x.cliente_id === id && x.plataforma === r));
  // multi: 3+ plataformas, depois Meta+Google, depois só Meta, depois só Google, o resto no fim.
  const grupoMulti = (id: string) => { const r = redesDe(id); return r.length >= 3 ? 0 : r.includes("meta") && r.includes("google") ? 1 : r.includes("meta") ? 2 : r.includes("google") ? 3 : 4; };
  const chave = (c: ClienteRel): number => {
    const r = redesDe(c.id);
    switch (ordem) {
      case "agencia": return posAg(c);
      case "qtd": return -r.length;
      case "google": return r.includes("google") ? 0 : 1;
      case "meta": return r.includes("meta") ? 0 : 1;
      case "multi": return grupoMulti(c.id);
      default: return 0;
    }
  };
  // Agência por agência (na ordem configurada) por padrão; as outras ordens desempatam pelo nome.
  const doFiltro = visiveis.filter((c) => agencia === "Todas" || agLabel(c) === agencia).sort((a, b) => chave(a) - chave(b) || a.nome.localeCompare(b.nome));
  const lista = doFiltro.filter((c) => c.nome.toLowerCase().includes(busca.trim().toLowerCase()));
  const temConta = (id: string) => contas.some((c) => c.cliente_id === id);
  const alvo = doFiltro.filter((c) => temConta(c.id));
  const faltam = alvo.filter((c) => !descricaoValida(semanas[c.id], semanaRef));
  // Gera só quem tem a descrição da semana; os que faltam (ex.: sem campanha no período) não travam os outros.
  const prontos = alvo.filter((c) => descricaoValida(semanas[c.id], semanaRef));
  const podeGerar = prontos.length > 0 && !gerando;
  const cli = visiveis.find((c) => c.id === sel) ?? lista[0] ?? visiveis[0];
  const nOcultos = ocultos.clientes.size + ocultos.agencias.size;

  // A tela muda antes do banco: clicar em "Gerar" logo depois de digitar precisa usar o texto novo.
  const salvarSemanaDe = async (clienteId: string, s: SemanaRel) => {
    const antes = semanas[clienteId];
    setSemanas((m) => ({ ...m, [clienteId]: s }));
    try { await salvarSemana(clienteId, s); }
    catch (e) {
      setSemanas((m) => { const n = { ...m }; if (antes) n[clienteId] = antes; else delete n[clienteId]; return n; });
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar a semana.");
    }
  };

  const gerar = async () => {
    setGerando(true);
    const erros: string[] = [];
    let feitos = 0;
    for (const c of prontos) {
      try {
        const minhas = REDES.flatMap((r) => contas.filter((x) => x.cliente_id === c.id && x.plataforma === r));
        const linhas = await buscarLinhas(minhas, per);
        const entrada = montarEntrada(argsDoCliente({ cliente: c, contas, templates, uso, linhas, periodo: per, semana: semanas[c.id], semanaRef }));
        if ("erro" in entrada) { erros.push(entrada.erro); continue; }
        if (entrada.recomendacoes?.length && semanas[c.id]?.marca !== marcaNumeros(entrada)) { erros.push(`${c.nome}: recomendações feitas com outros números, refaça`); continue; }
        await salvarGerado({ cliente_id: c.id, texto: gerarRelatorio(entrada), ini: per.ini, fim: per.fim, plataformas: entrada.plataformas.map((p) => p.rede) });
        feitos++;
      } catch (e) {
        erros.push(`${c.nome}: ${e instanceof Error ? e.message : "falhou"}`);
      }
    }
    setGerando(false);
    if (feitos) toast.success(`${feitos} ${feitos === 1 ? "relatório gerado" : "relatórios gerados"}.`);
    if (erros.length) toast.error(`${erros.length} sem relatório: ${erros.join(" | ")}`, { duration: 15000 });
    await recarregar();
  };

  // Enfileira a nota de cada plataforma dos clientes já gerados; o agente local grava no vault do Obsidian.
  const gravarObsidian = async () => {
    setGravando(true);
    try {
      const notas: Parameters<typeof enfileirarGravacoes>[0] = [];
      for (const c of alvo) {
        const g = gerados[c.id];
        if (!g || g.ini !== per.ini || g.fim !== per.fim) continue; // texto de outro período não vai com as datas deste
        const minhas = REDES.flatMap((r) => contas.filter((x) => x.cliente_id === c.id && x.plataforma === r));
        const entrada = montarEntrada(argsDoCliente({ cliente: c, contas, templates, uso, linhas: await buscarLinhas(minhas, per), periodo: per, semana: semanas[c.id], semanaRef }));
        if ("erro" in entrada) continue;
        for (const n of montarNotas(entrada, g.texto, hojeSP())) notas.push({ cliente_id: c.id, cliente_nome: c.nome, plataforma: n.plataforma, nome: n.nome, inicio: n.inicio, fim: n.fim, conteudo: n.conteudo });
      }
      const novas = await enfileirarGravacoes(notas);
      toast.success(novas ? `${novas} ${novas === 1 ? "nota enviada" : "notas enviadas"} para gravar no Obsidian.` : "Nada novo: essas notas já estão na fila ou gravadas.");
      await recarregar();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível enfileirar."); }
    finally { setGravando(false); }
  };

  // Relatório do cliente (sem ações nem recomendações) para a IA entender a semana ao "Melhorar tudo".
  const contextoDe = async (c: ClienteRel) => {
    const minhas = REDES.flatMap((r) => contas.filter((x) => x.cliente_id === c.id && x.plataforma === r));
    const entrada = montarEntrada(argsDoCliente({ cliente: c, contas, templates, uso, linhas: await buscarLinhas(minhas, per), periodo: per, semana: semanas[c.id], semanaRef }));
    if ("erro" in entrada) return { texto: "", marca: "" };
    return { texto: gerarRelatorio({ ...entrada, acoes: [], recomendacoes: undefined, fechamento: undefined }), marca: marcaNumeros(entrada) };
  };

  const estado = (c: ClienteRel): { rotulo: string; cls: string; Icone: LucideIcon } => {
    if (!temConta(c.id)) return { rotulo: "Sem conta ligada", cls: "text-muted-foreground", Icone: Clock };
    if (!descricaoValida(semanas[c.id], semanaRef)) return { rotulo: "Falta a descrição da semana", cls: "text-amber-600 dark:text-amber-400", Icone: Pencil };
    if (gerados[c.id]) return { rotulo: "Gerado hoje", cls: "text-emerald-600 dark:text-emerald-400", Icone: FileText };
    return { rotulo: "Dados prontos", cls: "text-sky-600 dark:text-sky-400", Icone: BarChart3 };
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight"><FileBarChart className="h-6 w-6" />Relatórios</h1>
        <span className="text-xs text-muted-foreground">
          {ultimoEnvio ? `Dados do Google até ${quando(ultimoEnvio)}` : "Nenhum envio do Google ainda"}
        </span>
      </div>

      <div className={cn("flex flex-wrap items-center gap-2", aba === "envio" && "hidden")}>
        <div className="flex flex-wrap gap-1">
          {["Todas", ...agenciasVisiveis].map((a) => (
            <button key={a} type="button" onClick={() => setAgencia(a)} className={cn("rounded-full border px-3 py-1 text-sm", agencia === a ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{a}</button>
          ))}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Buscar cliente" aria-label="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          <Button variant="outline" disabled={sincronizando} onClick={() => void sincronizar()}><RefreshCw className={cn("mr-1.5 h-4 w-4", sincronizando && "animate-spin")} />{sincronizando ? "Sincronizando…" : "Sincronizar"}</Button>
          {/* modal={false}: abrir um diálogo a partir do item não deixa o corpo da página travado (pointer-events). */}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="outline"><Settings className="mr-1.5 h-4 w-4" />Configurações{nOcultos > 0 && <span className="ml-1.5 rounded bg-muted px-1.5 text-xs">{nOcultos}</span>}</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={() => setDlgConta(true)}><Plus className="mr-2 h-4 w-4" />Nova conta</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => { setDlgLista(true); void atualizarContasMeta().then(() => recarregar()); }}><Plug className="mr-2 h-4 w-4" />Conectar conta</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDlgMet(true)}><ListChecks className="mr-2 h-4 w-4" />Métricas</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDlgVis(true)}><EyeOff className="mr-2 h-4 w-4" />Ocultar{nOcultos > 0 && <span className="ml-auto rounded bg-muted px-1.5 text-xs">{nOcultos}</span>}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex gap-1 border-b">
        {([["relatorios", "Relatórios"], ["envio", "Envio"]] as const).map(([k, v]) => (
          <button key={k} type="button" onClick={() => setAba(k)} className={cn("-mb-px border-b-2 px-3 py-2 text-sm font-medium", aba === k ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{v}</button>
        ))}
      </div>

      {aba === "envio" ? (
        <EnvioRelatorios clientes={visiveis} gerados={gerados} agencias={agenciasVisiveis} agLabel={agLabel} hexDe={(a) => meta(a)?.hex} />
      ) : (<>
      <PeriodoBarra valor={periodo} onChange={setPeriodo} compIni={compIni} compFim={compFim} />

      <div ref={grade} className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col gap-3">
          <div className="shrink-0 space-y-2 rounded-lg border bg-card p-2.5">
            <Button variant="outline" className="w-full px-2" disabled={alvo.length === 0} onClick={() => setDlgSemana(true)}>
              <ListChecks className="mr-1.5 h-4 w-4 shrink-0" /><span className="truncate">Preencher semana</span>
              {faltam.length > 0 && <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 text-xs text-amber-700 dark:text-amber-300">{faltam.length}</span>}
            </Button>
            <p className={cn("text-xs", faltam.length ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
              {alvo.length === 0 ? "Nenhum cliente com conta ligada" : faltam.length ? `Faltam ${faltam.length} de ${alvo.length} descrições da semana` : `${alvo.length} de ${alvo.length} descrições preenchidas`}
            </p>
            <Button className="w-full" disabled={!podeGerar} onClick={gerar}>
              <Sparkles className="mr-1.5 h-4 w-4" />{gerando ? "Gerando..." : "Gerar relatórios"}{prontos.length > 0 && <span className="ml-1.5 rounded bg-primary-foreground/20 px-1.5 text-xs">{prontos.length}</span>}
            </Button>
            <Button variant="outline" className="w-full px-2" disabled={gravando || !alvo.some((c) => gerados[c.id]?.ini === per.ini && gerados[c.id]?.fim === per.fim)} onClick={() => void gravarObsidian()}>
              <BookOpen className="mr-1.5 h-4 w-4 shrink-0" /><span className="truncate">{gravando ? "Enviando..." : "Gravar no Obsidian"}</span>
            </Button>
            {gravacoes.some((x) => Date.now() - new Date(x.criado_em).getTime() < 24 * 3600 * 1000 || x.status === "erro") && (
              <p className="text-xs text-muted-foreground">
                {(() => {
                  const h = gravacoes.filter((x) => Date.now() - new Date(x.criado_em).getTime() < 24 * 3600 * 1000);
                  const n = (s: string) => h.filter((x) => x.status === s).length;
                  return [n("pendente") + n("gravando") ? `${n("pendente") + n("gravando")} na fila` : "", n("gravado") ? `${n("gravado")} gravadas` : "", n("ja_existia") ? `${n("ja_existia")} já existiam` : ""].filter(Boolean).join(" · ");
                })()}
                {gravacoes.filter((x) => x.status === "erro").map((x) => <span key={x.id} className="block text-destructive">{x.cliente_nome} ({x.plataforma}): {x.erro}</span>)}
              </p>
            )}
          </div>
          <select className="h-9 shrink-0 rounded-md border border-input bg-background px-2.5 text-sm" aria-label="Ordenar clientes" value={ordem} onChange={(e) => setOrdem(e.target.value as keyof typeof ORDENS)}>
            {Object.entries(ORDENS).map(([k, v]) => <option key={k} value={k}>Ordenar: {v}</option>)}
          </select>
          <div className="min-h-0 divide-y overflow-y-auto rounded-lg border bg-card">
            {!carregou && <p className="p-4 text-sm text-muted-foreground">Carregando...</p>}
            {carregou && lista.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nenhum cliente.</p>}
            {lista.map((c) => {
              const E = estado(c);
              const redes = REDES.filter((r) => contas.some((x) => x.cliente_id === c.id && x.plataforma === r));
              return (
                <div key={c.id} role="button" tabIndex={0} onClick={() => setSel(c.id)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) setSel(c.id); }}
                  style={{ borderLeft: `4px solid ${meta(c.agencia)?.hex ?? "transparent"}`, backgroundColor: `${meta(c.agencia)?.hex ?? "#000000"}10` }}
                  className={cn("flex w-full cursor-pointer items-center gap-3 px-3 py-3 text-left hover:brightness-110", cli?.id === c.id && "ring-1 ring-inset ring-primary/60")}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5"><span className="truncate font-medium">{c.nome}</span><E.Icone className={cn("h-3.5 w-3.5 shrink-0", E.cls)} aria-label={E.rotulo}><title>{E.rotulo}</title></E.Icone></div>
                    <div className="mt-0.5"><span className="inline-block rounded border px-1.5 text-[10px]" style={agenciaBadgeStyle(meta(c.agencia)?.hex)}>{agLabel(c)}</span></div>
                  </div>
                  <div className="flex w-20 shrink-0 items-center justify-center gap-2">{redes.map((r) => <Logo key={r} rede={r} size={22} />)}</div>
                </div>
              );
            })}
          </div>
        </div>

        {cli ? (
          <div className="min-h-0 min-w-0 lg:overflow-y-auto">
          <DetalheCliente
            cliente={cli} agencia={agLabel(cli)} contas={contas} templates={templates} uso={uso} semana={semanas[cli.id]} semanaRef={semanaRef}
            periodo={per} gerado={gerados[cli.id]} versaoDados={versaoDados} versaoSemana={versaoSemana}
            onConfig={() => { setDlgConfig(true); void atualizarContasMeta().then(() => recarregar()); }}
            onImportar={(rede) => { const conta = contas.find((c) => c.cliente_id === cli.id && c.plataforma === rede); if (conta) setImportando({ rede, conta }); }}
            onSalvarSemana={(s) => salvarSemanaDe(cli.id, s)}
            onSalvarTexto={async (texto, plataformas) => { await salvarGerado({ cliente_id: cli.id, texto, ini: per.ini, fim: per.fim, plataformas }); await recarregar(); }}
          />
          </div>
        ) : (
          <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{carregou ? "Nenhum cliente visível. Use Ocultar para reexibir." : "Carregando..."}</p>
        )}
      </div>
      </>)}

      <SemanaDialog
        aberto={dlgSemana} onFechar={() => { setDlgSemana(false); setVersaoSemana((v) => v + 1); }}
        alvo={alvo} contas={contas} semanas={semanas} semanaRef={semanaRef} agLabel={agLabel} agencias={agenciasVisiveis} contextoDe={contextoDe} onSalvar={salvarSemanaDe}
      />
      {cli && <ConfigCliente aberto={dlgConfig} onFechar={() => setDlgConfig(false)} cliente={cli} contas={contas} clientes={clientes} onSalvo={recarregar} />}
      <ConectarContasDialog
        aberto={dlgLista} onFechar={() => setDlgLista(false)} clientes={visiveis} contas={contas} agencias={agenciasVisiveis} agLabel={agLabel}
        onEscolher={(c) => { setDlgLista(false); setCfgMassa(c); }}
      />
      {cfgMassa && (
        <ConfigCliente
          aberto onFechar={() => setCfgMassa(null)} cliente={cfgMassa} contas={contas} clientes={clientes} onSalvo={recarregar}
          onVoltar={() => { setCfgMassa(null); setDlgLista(true); }}
        />
      )}
      <PromptContaDialog aberto={dlgConta} onFechar={() => setDlgConta(false)} />
      <MetricasDialog
        aberto={dlgMet} onFechar={() => setDlgMet(false)} templates={templates} uso={uso} contas={contas} clientes={clientes}
        ocultos={ocultos} agencias={agenciasVisiveis} agLabel={agLabel} onMudou={recarregar}
      />
      <VisibilidadeDialog
        aberto={dlgVis} onFechar={() => setDlgVis(false)} clientes={clientes} agencias={nomesAgencias} agLabel={agLabel}
        ocultosCli={ocultos.clientes} ocultasAg={ocultos.agencias} onMudou={recarregar}
      />
      {importando && (
        <ImportarCsvDialog
          aberto onFechar={() => setImportando(null)} rede={importando.rede} conta={importando.conta} ini={periodo.ini} fim={periodo.fim}
          onImportado={() => { setVersaoDados((v) => v + 1); }}
        />
      )}
    </div>
  );
}
