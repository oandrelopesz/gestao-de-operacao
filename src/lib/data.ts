import { supabase } from "@/integrations/supabase/client";
import { parseOperacoesResumo } from "@/lib/clientes";
import { formatMoeda } from "@/lib/moedas";
import { churnEncerrado, filtroClienteDisponivel } from "@/lib/churn";
import { categoriaDoScore } from "@/lib/nps";
import { fetchDemandaColunas } from "@/lib/demandaColunas";
import { fetchCursoCategorias } from "@/lib/cursoCategorias";
import { fetchHabilidades } from "@/lib/habilidades";
import { fetchPdfBiblioteca } from "@/lib/pdfs";
import { CAMPOS_REUNIAO, normalizarReuniao, ordenar, type ReuniaoFireflies } from "@/lib/fireflies";
import type { Passo } from "@/lib/processosService";
import { hasCached, setCached } from "@/lib/pageCache";
import { carregarColunas as carregarColunasCrm, carregarEventos as carregarEventosCrm, carregarLeads as carregarLeadsCrm } from "@/lib/crmDados";
import { emLotes } from "@/lib/aquecimento";
import { hojeBrasilia } from "@/lib/entrega";
import { enriquecerPorCliente } from "@/lib/financeiroPorClienteDados";
import type { QueryClient } from "@tanstack/react-query";

/**
 * Carregadores compartilhados entre as páginas e o pré-aquecimento do cache.
 * Cada função devolve exatamente o que a página correspondente exibe, para que
 * o conteúdo pré-carregado seja o mesmo que a página renderiza.
 */

export const CACHE_KEYS = {
  demandas: "demandas",
  clientesLite: "clientes-lite",
  colunas: "demanda-colunas",
  clientesView: "clientes-view",
  clientesChurn: "clientes-churn",
  clientesPausados: "clientes-pausados",
  saldoFora: "saldo-fora",
  saldo: "saldo",
  acessos: "acessos",
  financeiro: "financeiro",
  /** Recebimentos da aba Financeiro desde o primeiro mês cobrado (carregados junto com a financeiro_view) */
  financeiroRegistros: "financeiro.registros",
  cursos: "cursos",
  cursoCategorias: "curso-categorias",
  livros: "livros",
  habilidades: "habilidades",
  pdfs: "pdfs",
  fireflies: "fireflies",
  crmColunas: "crm-colunas",
  crmLeads: "crm-leads",
  crmEventos: "crm-eventos",
  ideias: "ideias",
  /** Mesma chave de CACHE_CATEGORIAS_IDEIAS (src/lib/ideiasCategorias.ts) */
  ideiasCategorias: "ideias.categorias",
  links: "links.lista",
  linksTemas: "links.temas",
  utms: "utm.lista",
  utmClientes: "utm.clientes",
  taxas: "taxas.templates",
  notas: "notas.lista",
  notasTemas: "notas.temas",
  verDepois: "ver-depois",
  verDepoisTipos: "ver-depois.tipos",
  prompts: "prompts-edicao",
  onboardingClientes: "onboarding.clientes",
  onboardingProcessos: "onboarding.processos",
  onboardingRoadmaps: "onboarding.roadmaps",
  roadmaps: "roadmap.lista",
  roadmapPassosOnboarding: "roadmap.passos-onboarding",
  transcritor: "transcritor.lista",
  swipeConfig: "swipe.config",
  swipeNichos: "swipe.nichos",
  swipeItens: "swipe.itens",
  swipeFila: "swipe.fila",
} as const;

export async function loadDemandas() {
  const { data, error } = await supabase
    .from("demandas")
    .select("*, clientes(nome, agencia)")
    .order("ordem", { ascending: true })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function loadClientesLite() {
  const { data, error } = await supabase.from("clientes").select("id, nome, agencia").eq("arquivado", false).or(filtroClienteDisponivel()).order("nome");
  if (error) throw error;
  return (data || []) as { id: string; nome: string; agencia: string }[];
}

export const loadColunas = fetchDemandaColunas;

/**
 * clientes_view enriquecida com resumo de plataformas/verba (aba Clientes Ativos).
 * `arquivado` escolhe entre os clientes ativos (padrão, os do cache da aba) e os arquivados.
 */
async function buscarClientesView(arquivado: boolean) {
  const { data, error } = await supabase
    .from("clientes_view" as any)
    .select("*")
    .eq("arquivado", arquivado)
    .order("nome");
  if (error) throw error;

  const { data: saldos, error: saldosError } = await supabase
    .from("saldo_ads_view")
    .select("cliente_id, plataformas, verba_diaria_calc, ativo, operacao_nome, moeda");
  if (saldosError) console.warn("Erro ao buscar saldos para enriquecimento:", saldosError);

  // Churn que já valeu mora na aba Clientes em Churn; com contrato em vigor o cliente segue aqui até a data
  // Pausados moram na sub-aba Pausados
  const lista = ((data as any[]) || []).filter((cli) => !churnEncerrado(cli) && cli.status_operacional !== "pausado");
  return lista.map((cli) => {
    const cliSaldos = (saldos || []).filter((s) => s.cliente_id === cli.id && s.ativo !== false);
    const operacoes = parseOperacoesResumo(cli.operacoes);
    // Resumo por plataforma (na moeda da operação); com mais de uma operação, prefixa o nome dela
    const summary = cliSaldos
      .map((s) => {
        const platNames = s.plataformas && s.plataformas.length > 0 ? s.plataformas.join(", ") : "Outras";
        const verba = (s.verba_diaria_calc || 0) * 30;
        const prefixo = operacoes.length > 1 && s.operacao_nome ? `${s.operacao_nome}: ` : "";
        return `${prefixo}${platNames} ${formatMoeda(verba, s.moeda)}`;
      })
      .join(" / ");
    const uniquePlats = Array.from(new Set(cliSaldos.flatMap((s) => s.plataformas || [])));
    // A view ainda calcula nps_status em 45/35/25; a escala oficial é a 40/30/20 (a mesma da aba NPS)
    return {
      ...cli,
      nps_status: categoriaDoScore(cli.ultima_nps_score),
      operacoes,
      saldo_ads_summary: summary,
      plataformas_ativas: uniquePlats,
    };
  });
}

/** Clientes ativos (não arquivados) para a aba Clientes Ativos */
export function loadClientesView() {
  return buscarClientesView(false);
}

/** Clientes arquivados, para a opção "Mostrar arquivados" (fora do cache dos ativos) */
export function loadClientesArquivados() {
  return buscarClientesView(true);
}

/** Clientes em churn que já saíram (efeito imediato ou contrato vencido), arquivados ou não, do mais recente ao mais antigo */
export async function loadClientesChurn() {
  const { data, error } = await supabase
    .from("clientes_view" as any)
    .select("*")
    .eq("status_operacional", "churn")
    .order("churn_em", { ascending: false, nullsFirst: false });
  if (error) throw error;
  return ((data as any[]) || []).filter((cli) => churnEncerrado(cli));
}

/** Clientes pausados (não arquivados), para a sub-aba Pausados de Clientes */
export async function loadClientesPausados() {
  const { data, error } = await supabase
    .from("clientes_view" as any)
    .select("*")
    .eq("status_operacional", "pausado")
    .eq("arquivado", false)
    .order("nome");
  if (error) throw error;
  return (data as any[]) || [];
}

export async function loadSaldo() {
  const { data, error } = await supabase
    .from("saldo_ads_view")
    .select("*, clientes!inner(status_operacional, verba_ads)")
    .order("dias_restantes", { ascending: true, nullsFirst: false });
  if (error) throw error;
  // Plataformas desativadas no cadastro do cliente ficam fora do monitor (histórico preservado).
  // O filtro mora aqui, e não na página, porque o pré-carregamento guarda este mesmo resultado no cache.
  return ((data || []) as any[]).filter((r) => r.ativo !== false);
}

/** Contas de saldo de clientes pausados ou em churn (fora do monitor), para as abas Pausados e Em churn do Saldo */
export async function loadSaldoFora() {
  const { data, error } = await supabase
    .from("saldo_ads_fora_view" as any)
    .select("*")
    .order("cliente_nome");
  if (error) throw error;
  return ((data || []) as any[]).filter((r) => r.ativo !== false);
}

export async function loadAcessos() {
  const { data, error } = await supabase.from("acessos_clientes").select("*").order("nome");
  if (error) throw error;
  return (data || []) as any[];
}

export async function loadFinanceiro() {
  const { data, error } = await supabase.from("financeiro_view" as any).select("*").order("nome");
  if (error) throw error;
  // Fonte por cliente: valor do mês e lista de clientes vêm dos clientes da agência
  return enriquecerPorCliente(((data as any[]) || []), hojeBrasilia().slice(0, 7));
}

/**
 * Aba Financeiro: as fontes (financeiro_view) e os recebimentos de todas elas desde o primeiro mês cobrado (o
 * `cobranca_desde` mais antigo), de onde a aba monta a cobrança mês a mês: atrasado acumulado, meses e calendário.
 */
export async function loadFinanceiroCompleto() {
  const fontes = await loadFinanceiro();
  const [{ mesesNavegaveis }, { buscarRegistrosDesde }] = await Promise.all([
    import("@/lib/financeiroCobranca"),
    import("@/lib/financeiroAcoes"),
  ]);
  const registros = await buscarRegistrosDesde(`${mesesNavegaveis(fontes, hojeBrasilia())[0]}-01`);
  return { fontes, registros };
}

export async function loadCursos() {
  const [cursosRes, catsRes] = await Promise.all([
    supabase.from("cursos").select("*, curso_categorias(id, nome, cor)").order("nome", { ascending: true }),
    fetchCursoCategorias(),
  ]);
  if (cursosRes.error) throw cursosRes.error;
  const cursos = (cursosRes.data || []).map((c) => ({ ...c, em_andamento: !!c.em_andamento }));
  return { cursos: cursos as any[], categorias: catsRes };
}

export async function loadLivros() {
  const { data, error } = await supabase.from("livros").select("*").order("nome");
  if (error) throw error;
  return (data as any[]) || [];
}

/** Reuniões importadas do Fireflies (aba Fireflies): mais recente primeiro, sem data no fim. */
export async function loadFireflies(): Promise<ReuniaoFireflies[]> {
  const { data, error } = await supabase
    .from("fireflies_reunioes")
    .select(CAMPOS_REUNIAO)
    .order("data_hora", { ascending: false, nullsFirst: false });
  if (error) throw error;
  return ordenar(((data || []) as unknown as Record<string, unknown>[]).map(normalizarReuniao));
}

// Os carregadores das abas abaixo vêm por import dinâmico: o código deles fica no pacote da própria aba
// (já baixado quando ela abre) e não pesa na abertura das outras telas.
const processos = () => import("@/lib/processosService");

/** Links "Ver depois": não vistos primeiro, mais novos no topo. */
export async function loadVerDepois() {
  const { data, error } = await supabase.from("ver_depois").select("*").order("visto").order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []) as any[];
}

export interface PromptEdicao {
  id: string;
  cliente_id: string;
  titulo: string;
  conteudo: string;
  cliente_nome: string;
}

/** Prompts para edição, por cliente e título. Cliente arquivado ou com churn que já valeu: o prompt some da aba, mas segue no banco. */
export async function loadPromptsEdicao(): Promise<PromptEdicao[]> {
  const { data, error } = await supabase
    .from("prompts_edicao" as any)
    .select("id, cliente_id, titulo, conteudo, clientes(nome, arquivado, status_operacional, churn_efeito_imediato, contrato_ate)");
  if (error) throw error;
  return ((data as any[]) || [])
    .filter((p) => p.clientes && !p.clientes.arquivado && !churnEncerrado(p.clientes))
    .map(({ clientes, ...p }) => ({ ...p, cliente_nome: clientes.nome }))
    .sort((a, b) => a.cliente_nome.localeCompare(b.cliente_nome, "pt-BR") || a.titulo.localeCompare(b.titulo, "pt-BR"));
}

/** Onboarding → Em andamento: clientes em onboarding, processos ativos e os roadmaps ligados aos passos. */
export async function loadOnboardingAndamento() {
  const { fetchClientesEmOnboarding, fetchProcessos, fetchRoadmapsLigados } = await processos();
  const [clientes, lista] = await Promise.all([fetchClientesEmOnboarding(), fetchProcessos("onboarding", "ativos")]);
  const roadmaps = await fetchRoadmapsLigados(lista.flatMap((x) => x.passos.map((s) => s.id)));
  return { clientes, processos: lista, roadmaps };
}

/** Roadmap → Em andamento: roadmaps ativos e os passos de onboarding (para a ligação passo ↔ roadmap). */
export async function loadRoadmapAndamento() {
  const { fetchProcessos } = await processos();
  const [roadmaps, onboardings] = await Promise.all([fetchProcessos("roadmap", "ativos"), fetchProcessos("onboarding", "ativos")]);
  const passosOnboarding = new Map<string, Passo>();
  onboardings.forEach((p) => p.passos.forEach((s) => passosOnboarding.set(s.id, s)));
  return { roadmaps, passosOnboarding };
}

/** NPS de Clientes (React Query): mesmas chaves e consultas da aba, para o pré-aquecimento. */
export const NPS_CLIENTES_QUERY = {
  queryKey: ["clientes-ativos-nps"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("clientes")
      .select("id, nome, agencia, status_operacional, em_onboarding, nicho")
      .eq("arquivado", false)
      .or(filtroClienteDisponivel())
      .order("nome");
    if (error) throw error;
    return data || [];
  },
};
export const NPS_AVALIACOES_QUERY = {
  queryKey: ["nps-avaliacoes"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("nps_avaliacoes_view")
      .select("*")
      .order("data_avaliacao", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  },
};

/**
 * Pré-aquece o cache de todas as abas em segundo plano, para que a primeira troca de aba já encontre o
 * conteúdo pronto. Na ordem do menu, em lotes pequenos (`lote`), esperando `antes()` (navegador ocioso)
 * antes de cada lote; o que já está no cache (a tela aberta acabou de carregar) não é buscado de novo.
 * Falhas são silenciosas: a própria página tenta de novo ao abrir.
 */
export async function warmAllCaches(
  queryClient?: QueryClient,
  opcoes: { lote?: number; antes?: () => Promise<void>; cancelado?: () => boolean } = {},
): Promise<void> {
  const jobs: [string, () => Promise<unknown>][] = [
    // Operação
    [CACHE_KEYS.demandas, loadDemandas],
    [CACHE_KEYS.colunas, loadColunas],
    [CACHE_KEYS.clientesLite, loadClientesLite],
    [
      CACHE_KEYS.onboardingProcessos,
      async () => {
        const { clientes, processos, roadmaps } = await loadOnboardingAndamento();
        setCached(CACHE_KEYS.onboardingClientes, clientes);
        setCached(CACHE_KEYS.onboardingRoadmaps, roadmaps);
        return processos;
      },
    ],
    [
      CACHE_KEYS.roadmaps,
      async () => {
        const { roadmaps, passosOnboarding } = await loadRoadmapAndamento();
        setCached(CACHE_KEYS.roadmapPassosOnboarding, passosOnboarding);
        return roadmaps;
      },
    ],
    [CACHE_KEYS.ideias, async () => (await import("@/lib/ideias")).fetchIdeias()],
    [CACHE_KEYS.ideiasCategorias, async () => (await import("@/lib/ideiasCategorias")).fetchCategoriasIdeias()],
    [CACHE_KEYS.acessos, loadAcessos],
    [CACHE_KEYS.saldo, loadSaldo],
    // Comercial
    [CACHE_KEYS.clientesView, loadClientesView],
    [CACHE_KEYS.crmColunas, carregarColunasCrm],
    [CACHE_KEYS.crmLeads, carregarLeadsCrm],
    [CACHE_KEYS.crmEventos, carregarEventosCrm],
    // Pessoal
    [
      CACHE_KEYS.financeiro,
      async () => {
        // Fontes e recebimentos juntos, como a aba os carrega
        const { fontes, registros } = await loadFinanceiroCompleto();
        setCached(CACHE_KEYS.financeiroRegistros, registros);
        return fontes;
      },
    ],
    [
      CACHE_KEYS.cursos,
      async () => {
        const { cursos, categorias } = await loadCursos();
        setCached(CACHE_KEYS.cursoCategorias, categorias);
        return cursos;
      },
    ],
    [CACHE_KEYS.livros, loadLivros],
    [CACHE_KEYS.habilidades, fetchHabilidades],
    [CACHE_KEYS.verDepois, loadVerDepois],
    [
      CACHE_KEYS.verDepoisTipos,
      async () => {
        // A aba só troca os 6 tipos padrão quando a tabela devolve algum
        const tipos = await (await import("@/lib/verDepoisTipos")).fetchTiposVerDepois();
        if (!tipos.length) throw new Error("sem tipos");
        return tipos;
      },
    ],
    // Ferramentas
    [CACHE_KEYS.transcritor, async () => (await import("@/lib/transcritor")).fetchTranscricoes()],
    [CACHE_KEYS.fireflies, loadFireflies],
    [
      CACHE_KEYS.swipeItens,
      async () => {
        // Mesmas consultas da aba (a fila é opcional: se falhar, fica vazia)
        const { fetchSwipeConfig, fetchNichos, fetchItens, fetchFila } = await import("@/lib/swipe");
        const [config, nichos, itens, fila] = await Promise.all([fetchSwipeConfig(), fetchNichos(), fetchItens(), fetchFila().catch(() => [])]);
        setCached(CACHE_KEYS.swipeConfig, config);
        setCached(CACHE_KEYS.swipeNichos, nichos);
        setCached(CACHE_KEYS.swipeFila, fila);
        return itens;
      },
    ],
    [
      CACHE_KEYS.links,
      async () => {
        // Lista e temas juntos, como a aba os carrega
        const { fetchLinks, fetchTemas } = await import("@/lib/links");
        const [links, temas] = await Promise.all([fetchLinks(), fetchTemas()]);
        setCached(CACHE_KEYS.linksTemas, temas);
        return links;
      },
    ],
    [
      CACHE_KEYS.notas,
      async () => {
        const { fetchNotas, fetchTemasNotas } = await import("@/lib/notas");
        const [notas, temas] = await Promise.all([fetchNotas(), fetchTemasNotas()]);
        setCached(CACHE_KEYS.notasTemas, temas);
        return notas;
      },
    ],
    [CACHE_KEYS.pdfs, fetchPdfBiblioteca],
    [CACHE_KEYS.prompts, loadPromptsEdicao],
  ];

  const tarefas = jobs
    .filter(([key]) => !hasCached(key))
    .map(([key, load]) => async () => {
      try {
        setCached(key, await load());
      } catch {
        // tabela ausente ou sem permissão: a página mostra o próprio erro
      }
    });
  // NPS usa o React Query: pré-carrega nas mesmas chaves (a aba abre com os dados e atualiza por trás)
  if (queryClient) {
    if (queryClient.getQueryData(NPS_CLIENTES_QUERY.queryKey) === undefined) tarefas.push(() => queryClient.prefetchQuery(NPS_CLIENTES_QUERY));
    if (queryClient.getQueryData(NPS_AVALIACOES_QUERY.queryKey) === undefined) tarefas.push(() => queryClient.prefetchQuery(NPS_AVALIACOES_QUERY));
  }

  await emLotes(tarefas, opcoes.lote ?? tarefas.length, opcoes.antes ?? (async () => {}), opcoes.cancelado);
}
