import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

/**
 * Lembrar o estado da tela no F5 (pedido do André, 27/11/2026).
 *
 * Filtro, busca, aba interna, visão, ordenação e rolagem voltam iguais SÓ quando a página é recarregada
 * (F5 ou puxar para atualizar no celular) e só na aba em que o F5 foi dado. Trocar de aba dentro do
 * sistema e voltar começa do padrão, como antes. Tudo fica no sessionStorage: some ao fechar a aba do navegador.
 */

/** Endereço (pathname) da página quando ela foi carregada por um F5; null quando foi aberta de outro jeito. */
const caminhoRecarga: string | null = (() => {
  if (typeof window === "undefined" || typeof performance === "undefined") return null;
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return nav?.type === "reload" ? new URL(nav.name).pathname : null;
  } catch {
    return null;
  }
})();

/** Vira true na primeira troca de aba depois do F5: dali em diante nada mais é restaurado. */
let saiuDaPagina = false;
/** Cada estado é restaurado no máximo uma vez por carga (um componente que remonta não pega valor velho). */
const jaRestaurados = new Set<string>();

/** Chamado pelo layout a cada troca de endereço. */
export function marcarRota(caminho: string): void {
  if (caminho !== caminhoRecarga) saiuDaPagina = true;
}

/** True enquanto a tela atual é a que foi recarregada pelo F5 e ninguém trocou de aba ainda. */
export function podeRestaurar(): boolean {
  return !saiuDaPagina && caminhoRecarga !== null && typeof window !== "undefined" && window.location.pathname === caminhoRecarga;
}

export function lerSessao(chave: string): string | null {
  try {
    return window.sessionStorage.getItem(chave);
  } catch {
    return null;
  }
}

export function gravarSessao(chave: string, valor: unknown): void {
  try {
    window.sessionStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    // sem armazenamento (aba anônima cheia, bloqueio): só não lembra no F5
  }
}

export function apagarSessao(chave: string): void {
  try {
    window.sessionStorage.removeItem(chave);
  } catch {
    // idem
  }
}

const tipo = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
const objetoSimples = (v: unknown): v is Record<string, unknown> => tipo(v) === "object";

/**
 * Valor salvo, se for do mesmo tipo do padrão (depois de uma publicação um estado pode mudar de forma:
 * nesse caso fica o padrão, nunca um valor que quebra a tela). Padrão null aceita qualquer valor;
 * objeto salvo é mesclado sobre o padrão, para campos novos não virem undefined.
 */
export function valorRestaurado<T>(bruto: string | null, padrao: T): T {
  if (bruto === null) return padrao;
  let v: unknown;
  try {
    v = JSON.parse(bruto);
  } catch {
    return padrao;
  }
  if (tipo(padrao) === "null") return v as T;
  if (tipo(v) !== tipo(padrao)) return padrao;
  if (objetoSimples(v) && objetoSimples(padrao)) return { ...padrao, ...v } as T;
  return v as T;
}

/**
 * Igual ao useState, mas o valor volta depois de um F5 na mesma aba. `nome` precisa ser único dentro da aba
 * (a chave é endereço + nome). Só para valores que viram JSON (texto, número, booleano, lista, objeto simples).
 * `ajustar` corrige o valor salvo antes de usar (ex.: um atalho de datas "Últimos 7 dias" é recalculado para hoje).
 */
export function useEstadoF5<T>(nome: string, padrao: T | (() => T), ajustar?: (salvo: T) => T): [T, Dispatch<SetStateAction<T>>] {
  const [chave] = useState(() => (typeof window === "undefined" ? "" : `f5:${window.location.pathname}:${nome}`));
  const [valor, setValor] = useState<T>(() => {
    const p = typeof padrao === "function" ? (padrao as () => T)() : padrao;
    if (!chave || jaRestaurados.has(chave) || !podeRestaurar()) return p;
    const bruto = lerSessao(chave);
    return bruto !== null && ajustar ? ajustar(valorRestaurado(bruto, p)) : valorRestaurado(bruto, p);
  });
  useEffect(() => {
    if (chave) jaRestaurados.add(chave);
  }, [chave]);
  // Grava também na montagem: voltar para a aba com o padrão sobrescreve o valor de uma visita antiga
  useEffect(() => {
    if (chave) gravarSessao(chave, valor);
  }, [chave, valor]);
  return [valor, setValor];
}

/** O mínimo de um elemento do DOM que o caminho usa (permite testar sem navegador). */
export interface NoDom {
  tagName: string;
  parentElement: NoDom | null;
  children: ArrayLike<NoDom>;
}

/** Caminho do elemento a partir da raiz da página, por posição e tag ("0.div/3.section"); null fora da raiz. */
export function caminhoDoElemento(el: NoDom, raiz: NoDom): string | null {
  const partes: string[] = [];
  let n: NoDom | null = el;
  while (n && n !== raiz) {
    const pai: NoDom | null = n.parentElement;
    if (!pai) return null;
    partes.unshift(`${Array.prototype.indexOf.call(pai.children, n)}.${n.tagName.toLowerCase()}`);
    n = pai;
  }
  return n === raiz && partes.length ? partes.join("/") : null;
}

/** Elemento no caminho salvo, ou null se a tela ainda não tem esse elemento (dados carregando). */
export function acharElemento<N extends NoDom>(raiz: N, caminho: string): N | null {
  let n: NoDom = raiz;
  for (const parte of caminho.split("/")) {
    const ponto = parte.indexOf(".");
    const filho: NoDom | undefined = n.children[Number(parte.slice(0, ponto))];
    if (!filho || filho.tagName.toLowerCase() !== parte.slice(ponto + 1)) return null;
    n = filho;
  }
  return n as N;
}
