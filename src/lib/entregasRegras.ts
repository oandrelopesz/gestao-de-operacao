// Regras puras da aba Entregas pendentes: sem imports, rodam no navegador e no node --test.
export type AnexoEntrega = { chave: string; nome: string; mime: string; tamanho: number; documento: boolean };
export type PassoDb = {
  id: string; entrega_id: string; ordem: number; tipo: "texto" | "audio" | "arquivo"; texto: string | null; anexo: AnexoEntrega | null;
  sugestao_id: string | null; sugestao?: { estado: string; agendada_para: string | null; erro: string | null } | null;
};
export type EstadoPasso = "rascunho" | "agendado" | "enviando" | "falhou";
export type EstadoEntrega = "pessoal" | "rascunho" | "agendada" | "com_falha";

/** Sem sugestão (ou com sugestão descartada) é rascunho. Passo enviado não existe: o trigger apaga. */
export function estadoDoPasso(p: PassoDb): EstadoPasso {
  const e = p.sugestao_id ? p.sugestao?.estado : undefined;
  return e === "agendada" ? "agendado" : e === "enviando" ? "enviando" : e === "falhou" ? "falhou" : "rascunho";
}
export function estadoDaEntrega(clienteId: string | null, passos: PassoDb[]): EstadoEntrega {
  if (!clienteId) return "pessoal";
  const e = passos.map(estadoDoPasso);
  return e.includes("falhou") ? "com_falha" : e.some((x) => x === "agendado" || x === "enviando") ? "agendada" : "rascunho";
}
export const podeCancelar = (p: PassoDb) => estadoDoPasso(p) === "agendado";
export const podeEditar = (p: PassoDb) => ["rascunho", "falhou"].includes(estadoDoPasso(p));
export const diasRestantes = (expiraEm: string, agora = Date.now()) => Math.max(0, Math.ceil((Date.parse(expiraEm) - agora) / 86400e3));

/** Nome seguro para a chave do R2 (sem caminho, sem acento, só A-Z a-z 0-9 . _ -). */
export function nomeChave(nome: string): string {
  const base = nome.split("/").pop() ?? "";
  const limpo = base.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]/g, "_").slice(-100);
  return limpo || "arquivo";
}
/** Caminho dentro do módulo `entregas` (a chave completa é `entregas/<isto>`). */
export const caminhoDoPasso = (entregaId: string, passoId: string, nome: string) => `${entregaId}/${passoId}-${nomeChave(nome)}`;

/** Valor para <input type="datetime-local">: amanhã às 09:00, hora local. */
export function amanhaAs9(agora = new Date()): string {
  const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1, 9, 0);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}
