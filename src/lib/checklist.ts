// Checklist de próximos passos (aba /checklist): texto pronto para o WhatsApp.
// Negrito = *texto*, itálico = _texto_. Concluídos vêm primeiro em cada seção.
import { buscar, normalizarBusca } from "./search.ts";

export type Parte = "nossa" | "cliente";
export interface Passo { id: string; parte: Parte; texto: string; prazo: string | null; concluido: boolean; drive: boolean; link: string }
export interface PassoTemplate { parte: Parte; texto: string; drive: boolean }
export interface DadosMensagem { cliente: string; aguia: boolean; tituloNossa: string; tituloCliente: string; passos: Passo[] }

const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\.$/, "");
const TITULO_M = new Set(["dr", "sr", "prof", "padre", "pastor"]);
const TITULO_F = new Set(["dra", "sra", "profa", "pastora"]);
const EMPRESA_F = new Set(["clinica", "loja", "academia", "empresa", "escola", "farmacia", "padaria", "pizzaria", "barbearia", "imobiliaria",
  "construtora", "agencia", "casa", "rede", "distribuidora", "otica", "estetica", "boutique", "confeitaria", "hamburgueria", "lanchonete",
  "sorveteria", "livraria", "papelaria", "odontologia", "pousada", "igreja", "faculdade", "creche"]);
const EMPRESA_M = new Set(["restaurante", "instituto", "grupo", "colegio", "centro", "studio", "estudio", "consultorio", "escritorio", "salao",
  "hospital", "laboratorio", "mercado", "supermercado", "posto", "hotel", "espaco", "atelie", "bar", "cafe", "condominio", "curso", "buffet"]);
// ponytail: nomes femininos que não terminam em "a" nem em ane/ine/ele/ise/ice/ene; o título da seção é editável para o resto.
const NOME_F = new Set(["beatriz", "raquel", "isabel", "ester", "ingrid", "carmen", "thais", "ines", "liz", "lis", "ruth", "rute", "miriam",
  "simone", "nicole", "ivone", "lourdes", "mercedes", "rachel", "yasmin", "jasmin", "evelyn", "kelly", "sueli", "suely", "nathaly"]);

const tokens = (nome: string) => nome.trim().split(/\s+/).filter(Boolean);

export function preposicao(nome: string): "do" | "da" {
  const t0 = sem(tokens(nome)[0] ?? "");
  if (TITULO_F.has(t0)) return "da";
  if (TITULO_M.has(t0)) return "do";
  if (EMPRESA_F.has(t0)) return "da";
  if (EMPRESA_M.has(t0)) return "do";
  return NOME_F.has(t0) || /a$/.test(t0) || /(ane|ine|ele|ise|ice|ene)$/.test(t0) ? "da" : "do";
}

/** Com título (Dr, Dra...): título + primeiro nome. Sem título: o nome inteiro. */
export function nomeCurto(nome: string): string {
  const t = tokens(nome);
  const t0 = sem(t[0] ?? "");
  return (TITULO_M.has(t0) || TITULO_F.has(t0)) && t.length >= 2 ? `${t[0]} ${t[1]}` : t.join(" ");
}

export const tituloCliente = (nome: string) => `Da parte ${preposicao(nome)} ${nomeCurto(nome)}:`;
export const tituloEquipe = (agenciaId: string, label: string) => (agenciaId === "pessoais" ? "Da nossa parte:" : `Da parte da ${label}:`);

export const novoPasso = (parte: Parte): Passo => ({ id: crypto.randomUUID(), parte, texto: "", prazo: null, concluido: false, drive: false, link: "" });
export const passosDeTemplate = (t: PassoTemplate[]): Passo[] => t.map((x) => ({ ...novoPasso(x.parte), texto: x.texto, drive: x.drive }));
export const paraTemplate = (p: Passo[]): PassoTemplate[] => p.map(({ parte, texto, drive }) => ({ parte, texto, drive }));

export const ordenar = (p: Passo[]): Passo[] => [...p.filter((x) => x.concluido), ...p.filter((x) => !x.concluido)];

// Asterisco no meio quebra o negrito do WhatsApp; quebra de linha dentro do passo também.
const limpar = (s: string) => s.replace(/\*/g, "").replace(/\s+/g, " ").trim();
const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function montarMensagem(d: DadosMensagem): string {
  const blocos = [`${d.aguia ? "🦅 " : ""}*CHECKLIST DE PRÓXIMOS PASSOS - ${limpar(d.cliente).toLocaleUpperCase("pt-BR")}*`];
  for (const [parte, titulo, bola] of [["nossa", d.tituloNossa, "🔵"], ["cliente", d.tituloCliente, "⚪"]] as const) {
    const passos = ordenar(d.passos.filter((p) => p.parte === parte && limpar(p.texto)));
    if (!passos.length) continue;
    blocos.push(`*${limpar(titulo)}*`);
    for (const p of passos) {
      const linhas = [`${bola} *${limpar(p.texto)}*`];
      if (p.concluido) linhas.push("_Concluído_ ✅");
      else {
        if (p.prazo) linhas.push(`_Prazo: até ${dataCurta(p.prazo)}_`);
        if (p.drive && p.link.trim()) linhas.push(p.link.trim());
      }
      blocos.push(linhas.join("\n"));
    }
  }
  return blocos.join("\n\n");
}

/** Mesmo passo, ignorando acento, caixa, pontuação e espaços. */
export const mesmoPasso = (a: string, b: string) => normalizarBusca(a) === normalizarBusca(b);

/** Passos padrão da parte que batem com o que está digitado (busca tolerante do sistema). Vazio: todos da parte. */
export function sugestoes<T extends PassoTemplate>(padroes: T[], parte: Parte, texto: string, max = 8): { itens: T[]; mensagem: string | null } {
  const daParte = padroes.filter((p) => p.parte === parte && !mesmoPasso(p.texto, texto));
  const r = buscar(daParte, texto, (p) => [p.texto]);
  return { itens: r.itens.slice(0, texto.trim() ? max : daParte.length), mensagem: r.modo === "parecidos" ? r.mensagem : null };
}
