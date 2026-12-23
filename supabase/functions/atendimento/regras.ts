// Regras puras do Atendimento (sem Deno nem rede), para testar com node --test.
// deno-lint-ignore-file no-explicit-any
export type Etiqueta = "effect" | "pessoal" | "spike" | "alt";
export type TipoAlerta = "sem_resposta" | "privado" | "pedido_spike" | "pedido_alt";
export const ETIQUETAS: Etiqueta[] = ["effect", "pessoal", "spike", "alt"];
export const TIPOS_ALERTA: TipoAlerta[] = ["sem_resposta", "privado", "pedido_spike", "pedido_alt"];
export const agenciaDaEtiqueta: Record<Etiqueta, string> = { effect: "effect", pessoal: "pessoais", spike: "spike", alt: "alt" };
export const LINK = "https://gestao.andrelopes.digital/atendimento";

export type Validado<T> = { ok: true; valor: T } | { ok: false; erro: string };
const falha = (erro: string): { ok: false; erro: string } => ({ ok: false, erro });
const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export const norm = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
/** Chave para casar nome de grupo: ignora emoji, pontuação e espaços a mais (o Grok e o WhatsApp divergem nisso). */
export const chaveGrupo = (s: string) => norm(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function jidDeTelefone(t: unknown): string | null {
  let d = String(t ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return /^55\d{10,11}$/.test(d) ? `${d}@s.whatsapp.net` : null;
}

export function casarCliente<T extends { nome: string }>(nome: string, clientes: T[]): T | null {
  const n = norm(nome);
  return clientes.find((c) => norm(c.nome) === n) ?? null;
}

export interface ItemSugestao { cliente: string; etiqueta: Etiqueta; chat: string; tipo: "grupo" | "privado"; telefone: string | null; texto: string; motivo: string }
export function validarSugestoes(c: any): Validado<{ rodada: "effect" | "pessoais"; itens: ItemSugestao[] }> {
  if (c?.rodada !== "effect" && c?.rodada !== "pessoais") return falha("rodada deve ser effect ou pessoais");
  if (!Array.isArray(c.itens) || !c.itens.length) return falha("itens vazio");
  if (c.itens.length > 60) return falha("itens: máximo 60 por envio");
  const itens: ItemSugestao[] = [];
  for (let i = 0; i < c.itens.length; i++) {
    const x = c.itens[i], p = `itens[${i}]`;
    const cliente = txt(x?.cliente); if (!cliente) return falha(`${p}.cliente vazio`);
    if (!ETIQUETAS.includes(x?.etiqueta)) return falha(`${p}.etiqueta inválida (effect, pessoal, spike ou alt)`);
    const chat = txt(x?.chat); if (!chat) return falha(`${p}.chat vazio`);
    if (x?.tipo !== "grupo" && x?.tipo !== "privado") return falha(`${p}.tipo deve ser grupo ou privado`);
    const texto = txt(x?.texto); if (!texto) return falha(`${p}.texto vazio`);
    if (texto.length > 4000) return falha(`${p}.texto passa de 4000 caracteres`);
    itens.push({ cliente, etiqueta: x.etiqueta, chat, tipo: x.tipo, telefone: txt(x?.telefone) || null, texto, motivo: txt(x?.motivo).slice(0, 1000) });
  }
  return { ok: true, valor: { rodada: c.rodada, itens } };
}

export interface ItemAlerta { tipo: TipoAlerta; cliente: string; etiqueta: Etiqueta; chat: string; chat_tipo: "grupo" | "privado"; telefone: string | null; ultima_msg_em: string | null; trecho: string; sugestao: string }
export function validarAlerta(c: any): Validado<ItemAlerta> {
  if (!TIPOS_ALERTA.includes(c?.tipo)) return falha("tipo inválido (sem_resposta, privado, pedido_spike ou pedido_alt)");
  const cliente = txt(c.cliente); if (!cliente) return falha("cliente vazio");
  if (!ETIQUETAS.includes(c?.etiqueta)) return falha("etiqueta inválida");
  const chat = txt(c.chat); if (!chat) return falha("chat vazio");
  if (c?.tipo_chat !== "grupo" && c?.tipo_chat !== "privado") return falha("tipo_chat deve ser grupo ou privado");
  let ultima: string | null = null;
  if (c.ultima_msg_em != null && c.ultima_msg_em !== "") {
    if (Number.isNaN(Date.parse(c.ultima_msg_em))) return falha("ultima_msg_em não é uma data ISO");
    ultima = new Date(c.ultima_msg_em).toISOString();
  }
  // Alerta sem resposta sugerida não entra: o André só aprova ou ajusta, nunca escreve do zero.
  const sugestao = txt(c.sugestao).slice(0, 4000);
  if (!sugestao) return falha("sugestao vazia: todo alerta precisa chegar com a mensagem sugerida para responder");
  return { ok: true, valor: { tipo: c.tipo, cliente, etiqueta: c.etiqueta, chat, chat_tipo: c.tipo_chat, telefone: txt(c.telefone) || null, ultima_msg_em: ultima, trecho: txt(c.trecho).slice(0, 500), sugestao } };
}

export function validarResolvido(c: any): Validado<{ chat: string; tipo: TipoAlerta | null; por: string; em: string | null }> {
  const chat = txt(c?.chat); if (!chat) return falha("chat vazio");
  const tipo = c?.tipo == null ? null : c.tipo;
  if (tipo !== null && !TIPOS_ALERTA.includes(tipo)) return falha("tipo inválido");
  const em = c?.em && !Number.isNaN(Date.parse(c.em)) ? new Date(c.em).toISOString() : null;
  return { ok: true, valor: { chat, tipo, por: txt(c?.por).slice(0, 80) || "equipe", em } };
}

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Troca "@Nome" por "@número" (é assim que o WhatsApp desenha a marcação) e devolve os jids marcados. O que não casou vai em `sem`. */
export function casarMencoes(texto: string, parts: { jid: string; nome: string }[]): { texto: string; mentioned: string[]; sem: string[] } {
  const mentioned: string[] = [];
  let saida = texto;
  const com = parts.filter((x) => x.nome.trim());
  const primeiro = (n: string) => n.trim().split(/\s+/)[0].toLowerCase();
  // nome completo e, quando é único no grupo, só o primeiro nome ("@André" casa "André Lopes")
  const apelidos = com.flatMap((p) => {
    const a = [{ jid: p.jid, nome: p.nome.trim() }];
    const pn = p.nome.trim().split(/\s+/)[0];
    if (pn.length >= 3 && pn !== p.nome.trim() && com.filter((x) => primeiro(x.nome) === pn.toLowerCase()).length === 1) a.push({ jid: p.jid, nome: pn });
    return a;
  });
  const re = (nome: string, f: string) => new RegExp(`@${escapar(nome)}(?![\\p{L}\\p{N}])`, f);
  const posicao = new Map<string, number>();
  for (const a of apelidos.sort((x, y) => y.nome.length - x.nome.length)) {
    const i = re(a.nome, "iu").exec(saida)?.index;
    if (i === undefined) continue;
    saida = saida.replace(re(a.nome, "giu"), `@${a.jid.split("@")[0]}`);
    if (!mentioned.includes(a.jid)) mentioned.push(a.jid);
    posicao.set(a.jid, Math.min(posicao.get(a.jid) ?? Infinity, re(a.nome, "iu").exec(texto)?.index ?? i));
  }
  // mentioned na ordem em que aparecem no texto (a troca vai do nome mais longo ao mais curto)
  mentioned.sort((a, b) => (posicao.get(a) ?? 0) - (posicao.get(b) ?? 0));
  const sem = [...new Set(saida.match(/@\p{L}[\p{L}\p{N}_.-]*/gu) ?? [])];
  return { texto: saida, mentioned, sem };
}

export function duplicado(enviadas: { jid: string; texto: string; enviada_em: string }[], jid: string, texto: string, agoraMs: number): boolean {
  const t = norm(texto);
  return enviadas.some((e) => e.jid === jid && norm(e.texto) === t && agoraMs - Date.parse(e.enviada_em) < 24 * 3600e3);
}

const duracao = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`);
export const avisoRodada = (rodada: "effect" | "pessoais", n: number) =>
  `📥 ${n} ${n === 1 ? "sugestão" : "sugestões"} ${rodada === "effect" ? "Effect" : "Pessoais"} esperando aprovação\n${LINK}`;
export function avisoAlerta(a: { tipo: TipoAlerta; cliente: string; ultima_msg_em: string | null }, agoraMs: number): string {
  const min = a.ultima_msg_em ? Math.max(1, Math.round((agoraMs - Date.parse(a.ultima_msg_em)) / 60_000)) : null;
  const corpo = a.tipo === "sem_resposta" ? `⏰ ${a.cliente}${min ? ` há ${duracao(min)}` : ""} sem resposta`
    : a.tipo === "privado" ? `📩 ${a.cliente}: mensagem nova no privado`
    : a.tipo === "pedido_spike" ? `🔷 ${a.cliente} (Spike) pediu algo e ninguém pegou`
    : `🟣 ${a.cliente} (Alt) pediu algo e ninguém pegou`;
  return `${corpo}\n${LINK}`;
}
export const resumoLote = (ok: number, falhou: number) =>
  `✅ ${ok} ${ok === 1 ? "enviada" : "enviadas"}${falhou ? ` · ⚠ ${falhou} ${falhou === 1 ? "falhou" : "falharam"}` : ""}\n${LINK}`;

/** Chats que o André já cobriu no dia (Brasília): mensagem agendada para hoje, saindo agora ou enviada hoje. O Grok pula esses chats. */
export interface ChatDoDia { cliente: string; chat: string; tipo: string; jid: string | null }
const diaSP = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
export function chatsDoDia(
  linhas: { cliente: string; chat_nome: string; chat_tipo: string; jid: string | null; estado: string; agendada_para: string | null; enviada_em: string | null }[],
  agoraMs: number,
): ChatDoDia[] {
  const hoje = diaSP(agoraMs), vistos = new Set<string>(), r: ChatDoDia[] = [];
  for (const l of linhas) {
    const vale = l.estado === "enviando" || (l.estado === "agendada" && (!l.agendada_para || diaSP(Date.parse(l.agendada_para)) <= hoje))
      || (l.estado === "enviada" && !!l.enviada_em && diaSP(Date.parse(l.enviada_em)) === hoje);
    const chave = l.jid || norm(l.chat_nome);
    if (!vale || vistos.has(chave)) continue;
    vistos.add(chave);
    r.push({ cliente: l.cliente, chat: l.chat_nome, tipo: l.chat_tipo, jid: l.jid });
  }
  return r;
}
export const chatCoberto = (cobertos: ChatDoDia[], jid: string | null, chat: string) =>
  cobertos.some((c) => (!!jid && c.jid === jid) || norm(c.chat) === norm(chat));

/** Move um grupo de mensagens agendadas: a mais cedo vai para `novoMs` e as outras mantêm a mesma distância dela. Com uma só, é o horário exato. */
export function deslocarHorarios(atuais: { id: string; agendada_para: string }[], novoMs: number): { id: string; agendada_para: string }[] {
  if (!atuais.length) return [];
  const menor = Math.min(...atuais.map((a) => Date.parse(a.agendada_para)));
  return atuais.map((a) => ({ id: a.id, agendada_para: new Date(novoMs + (Date.parse(a.agendada_para) - menor)).toISOString() }));
}

export const pausaAleatoria = (rand: () => number = Math.random) => 20_000 + Math.floor(rand() * 40_001);
export const esperaAte = (proximoEm: string | null, agoraMs: number) => (proximoEm ? Math.max(0, Date.parse(proximoEm) - agoraMs) : 0);

/** Números normalizados para comparar: "1.500,00", "1500" e "1500.0" viram o mesmo; "05" vira "5". */
export function numerosDoTexto(s: string): string[] {
  return (s.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => {
    let v = n;
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(v)) v = v.replace(/\./g, "").replace(",", "."); // 1.500,00
    else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(v)) v = v.replace(/,/g, ""); // 1,500.00
    else v = v.replace(",", ".");
    if (v.includes(".")) v = v.replace(/0+$/, "").replace(/\.$/, "");
    return v.replace(/^0+(?=\d)/, "");
  });
}
/** Números da saída que não existem no material (a IA não pode inventar número; reformatar pode). */
export function numerosInventados(material: string, saida: string): string[] {
  const orig = new Set(numerosDoTexto(material));
  return numerosDoTexto(saida).filter((n) => !orig.has(n));
}

// ---------------------------------------------------------------- anexos (fotos, vídeos, áudios, documentos)
/** Arquivo guardado no R2 (módulo "atendimento") que acompanha a mensagem. `documento`: manda como arquivo, sem virar foto, vídeo ou áudio. */
/** `legenda`: mensagem só deste arquivo (opcional); vazia, o arquivo segue a regra do texto principal. */
export interface Anexo { chave: string; nome: string; mime: string; tamanho: number; documento: boolean; legenda?: string }
export const MAX_ANEXOS = 10;
export const MAX_ANEXO_BYTES = 100 * 1024 * 1024;
/** Acima disso o WhatsApp costuma recusar foto, vídeo e áudio normais; como documento passa. */
export const LIMITE_MIDIA_BYTES = 16 * 1024 * 1024;
export const LEGENDA_MAX = 1000;
const CHAVE_ANEXO = /^(atendimento\/[A-Za-z0-9._-]{1,150}|entregas\/[0-9a-f-]{36}\/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,150})$/;

export function validarAnexos(v: unknown): Validado<Anexo[]> {
  if (v == null) return { ok: true, valor: [] };
  if (!Array.isArray(v)) return falha("anexos deve ser uma lista");
  if (v.length > MAX_ANEXOS) return falha(`anexos: máximo ${MAX_ANEXOS} por mensagem`);
  const r: Anexo[] = [];
  for (let i = 0; i < v.length; i++) {
    const a = v[i], p = `anexos[${i}]`;
    const chave = txt(a?.chave);
    if (!CHAVE_ANEXO.test(chave) || chave.includes("..")) return falha(`${p}.chave inválida`);
    const nome = txt(a?.nome).replace(/[\/]/g, "_").slice(0, 200) || "arquivo";
    const mime = /^[\w.+-]+\/[\w.+-]+$/.test(txt(a?.mime)) ? txt(a.mime).toLowerCase() : "application/octet-stream";
    const tamanho = Number(a?.tamanho);
    if (!Number.isFinite(tamanho) || tamanho < 0 || tamanho > MAX_ANEXO_BYTES) return falha(`${p}.tamanho passa de 100 MB`);
    const legenda = txt(a?.legenda);
    if (legenda.length > LEGENDA_MAX) return falha(`${p}.legenda passa de ${LEGENDA_MAX} caracteres`);
    r.push({ chave, nome, mime, tamanho, documento: a?.documento === true, ...(legenda ? { legenda } : {}) });
  }
  return { ok: true, valor: r };
}

export type TipoEnvio = "image" | "video" | "audio" | "document";
const IMAGENS = ["image/jpeg", "image/png", "image/webp"];
/** Como o arquivo sai no WhatsApp. Só vira foto o que o WhatsApp desenha como foto (jpeg, png, webp); o resto de imagem sai como documento. */
export function tipoDoAnexo(a: Pick<Anexo, "mime" | "documento">): TipoEnvio {
  if (a.documento) return "document";
  if (IMAGENS.includes(a.mime)) return "image";
  if (a.mime.startsWith("video/")) return "video";
  if (a.mime.startsWith("audio/")) return "audio";
  return "document";
}

export type Passo =
  | { tipo: "texto"; texto: string }
  | { tipo: "audio"; anexo: Anexo }
  | { tipo: "midia"; anexo: Anexo; mediatype: "image" | "video" | "document"; legenda: string };
/** Ordem de envio: cada anexo é uma mensagem. Arquivo com `legenda` própria leva a sua (áudio não aceita legenda: a mensagem sai logo depois dele).
 *  Texto principal: se algum arquivo tem legenda própria, vai antes, em mensagem separada; senão vai de legenda do primeiro anexo que aceita
 *  (áudio não aceita) e, sem esse anexo ou se for longo demais, também antes, em mensagem própria. */
export function planoDeEnvio(texto: string, anexos: Anexo[]): Passo[] {
  const t = texto.trim();
  const propria = anexos.some((a) => a.legenda?.trim());
  const passos: Passo[] = anexos.flatMap((anexo): Passo[] => {
    const tipo = tipoDoAnexo(anexo), l = anexo.legenda?.trim() ?? "";
    if (tipo === "audio") return [{ tipo: "audio", anexo }, ...(l ? [{ tipo: "texto", texto: l } as Passo] : [])];
    return [{ tipo: "midia", anexo, mediatype: tipo, legenda: l }];
  });
  if (!t) return passos;
  const i = propria ? -1 : passos.findIndex((p) => p.tipo === "midia");
  if (i >= 0 && t.length <= LEGENDA_MAX) (passos[i] as Extract<Passo, { tipo: "midia" }>).legenda = t;
  else passos.unshift({ tipo: "texto", texto: t });
  return passos;
}

/** Texto + arquivos que identificam a mensagem para o bloqueio de duplicado (mesma foto com a mesma legenda no mesmo chat em 24 h). */
export const assinaturaEnvio = (texto: string, anexos: Pick<Anexo, "nome" | "tamanho" | "documento" | "legenda">[] | null | undefined) =>
  `${texto}${(anexos ?? []).map((a) => `\n[anexo] ${a.nome} ${a.tamanho} ${a.documento ? "doc" : ""} ${a.legenda ?? ""}`).join("")}`;
