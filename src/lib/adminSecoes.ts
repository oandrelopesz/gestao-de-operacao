// Seções do Admin (?secao= na URL) e os grupos da navegação, na mesma ordem do menu lateral do sistema.
export const SECOES = [
  { id: "geral", label: "Geral" },
  { id: "demandas", label: "Demandas" },
  { id: "ideias", label: "Ideias" },
  { id: "onboarding", label: "Onboarding" },
  { id: "roadmap", label: "Roadmap" },
  { id: "relatorios", label: "Relatórios" },
  { id: "atendimento", label: "Atendimento" },
  { id: "nps", label: "NPS" },
  { id: "instagram", label: "Instagram" },
  { id: "financeiro", label: "Financeiro" },
  { id: "cursos", label: "Cursos" },
  { id: "livros", label: "Livros" },
  { id: "habilidades", label: "Habilidades" },
  { id: "ver-depois", label: "Ver depois" },
  { id: "transcritor", label: "Transcritor" },
  { id: "swipe", label: "Swipe file" },
  { id: "taxas", label: "Taxas" },
  { id: "checklist", label: "Checklist" },
  { id: "pdfs", label: "Arquivos" },
  { id: "links", label: "Links" },
  { id: "notas", label: "Notas" },
  { id: "fluxogramas", label: "Fluxogramas" },
] as const;

export type Secao = (typeof SECOES)[number]["id"];

export const GRUPOS_ADMIN: { titulo: string; ids: readonly Secao[] }[] = [
  { titulo: "Geral", ids: ["geral"] },
  { titulo: "Operação", ids: ["demandas", "ideias", "onboarding", "roadmap", "relatorios", "atendimento", "nps", "instagram"] },
  { titulo: "Pessoal", ids: ["financeiro", "cursos", "livros", "habilidades", "ver-depois"] },
  { titulo: "Ferramentas", ids: ["transcritor", "swipe", "taxas", "checklist", "pdfs", "links", "notas", "fluxogramas"] },
];

export const ehSecao = (v: unknown): v is Secao => SECOES.some((s) => s.id === v);
export const rotuloDaSecao = (id: Secao): string => SECOES.find((s) => s.id === id)!.label;
