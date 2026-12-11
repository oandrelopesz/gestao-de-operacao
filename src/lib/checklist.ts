// Checklist de próximos passos (aba /checklist): texto pronto para o WhatsApp.
// Negrito = *texto*, itálico = _texto_. Concluídos vêm primeiro em cada seção.
import { buscar, normalizarBusca } from "./search.ts";

export type Parte = "nossa" | "cliente";
// semData: o prazo não é uma data (ex.: depende do cliente); prazoLivre é o texto mostrado no lugar. Opcionais: checklists antigos não têm.
export interface Passo { id: string; parte: Parte; texto: string; prazo: string | null; concluido: boolean; drive: boolean; link: string; semData?: boolean; prazoLivre?: string }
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

/** Realoca por data de entrega os passos de uma parte: concluídos no topo, depois os com data (mais cedo primeiro), depois os sem data na ordem em que estavam. Outra parte não muda. */
export function ordenarPorPrazo(passos: Passo[], parte: Parte): Passo[] {
  const da = ordenar(passos.filter((p) => p.parte === parte));
  const feitos = da.filter((p) => p.concluido), abertos = da.filter((p) => !p.concluido);
  const datado = (p: Passo) => !!p.prazo && !p.semData;
  const comData = abertos.filter(datado).sort((a, b) => a.prazo!.localeCompare(b.prazo!));
  return [...passos.filter((p) => p.parte !== parte), ...feitos, ...comData, ...abertos.filter((p) => !datado(p))];
}

/** Concluídos primeiro; o resto fica na ordem que o usuário arrastou. */
export const ordenar = (p: Passo[]): Passo[] => [...p.filter((x) => x.concluido), ...p.filter((x) => !x.concluido)];

// Asterisco no meio quebra o negrito do WhatsApp; quebra de linha dentro do passo também.
const limpar = (s: string) => s.replace(/\*/g, "").replace(/\s+/g, " ").trim();
const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** ISO guardado → "dd/mm" (o campo do prazo não mostra ano). */
export const prazoTexto = (iso: string | null) => (iso ? dataCurta(iso) : "");

/** "dd/mm" → ISO com o ano inferido: o primeiro ano em que a data não passou há mais de 30 dias. Data impossível: null. */
export function prazoDeTexto(txt: string, hoje = new Date()): string | null {
  const m = /^(\d{2})\/(\d{2})$/.exec(txt.trim());
  if (!m) return null;
  const dia = +m[1], mes = +m[2], y = hoje.getFullYear();
  const limite = Date.UTC(y, hoje.getMonth(), hoje.getDate()) - 30 * 86400000;
  for (let ano = y - 1; ano <= y + 4; ano++) {
    const t = new Date(Date.UTC(ano, mes - 1, dia));
    if (t.getUTCMonth() !== mes - 1 || t.getUTCDate() !== dia || t.getTime() < limite) continue;
    return t.toISOString().slice(0, 10);
  }
  return null;
}

/** Percentual de passos concluídos (as duas partes somadas; só passos com texto). */
export const percentualConclusao = (passos: Passo[]): number => {
  const v = passos.filter((p) => limpar(p.texto));
  return v.length ? Math.round((v.filter((p) => p.concluido).length / v.length) * 100) : 0;
};

/** "0% 🟩🟩⬜… 100%" (10 quadrinhos: cabe numa linha do WhatsApp) e, logo abaixo, a linha da porcentagem. */
export function barraProgresso(pct: number): string {
  const cheios = Math.round(pct / 10);
  return `0% ${"🟩".repeat(cheios)}${"⬜".repeat(10 - cheios)} 100%\nPorcentagem de conclusão do onboarding: ${pct}%`;
}

export function montarMensagem(d: DadosMensagem): string {
  const blocos = [`${d.aguia ? "🦅 " : ""}*CHECKLIST DE PRÓXIMOS PASSOS - ${limpar(d.cliente).toLocaleUpperCase("pt-BR")}*`, barraProgresso(percentualConclusao(d.passos))];
  for (const [parte, titulo, bola] of [["nossa", d.tituloNossa, "🔵"], ["cliente", d.tituloCliente, "⚪"]] as const) {
    const passos = ordenar(d.passos.filter((p) => p.parte === parte && limpar(p.texto)));
    if (!passos.length) continue;
    blocos.push(`*${limpar(titulo)}*`);
    const itens: string[] = [];
    for (const p of passos) {
      const linhas = [`${bola} *${limpar(p.texto)}*`];
      if (p.concluido) linhas.push("- _Concluído_ ✅");
      else {
        const livre = (p.prazoLivre ?? "").replace(/[*_]/g, "").replace(/\s+/g, " ").trim();
        if (p.semData) { if (livre) linhas.push(`- *Prazo*: _${livre}_`); }
        else if (p.prazo) linhas.push(`- *Prazo*: _até ${dataCurta(p.prazo)}_`);
        if (p.drive && p.link.trim()) linhas.push(p.link.trim());
      }
      itens.push(linhas.join("\n"));
    }
    // Passos colados uns nos outros; linha em branco só entre o título da parte e o primeiro passo, e depois do último.
    blocos.push(itens.join("\n"));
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
