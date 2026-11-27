import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { acharElemento, apagarSessao, caminhoDoElemento, gravarSessao, lerSessao, marcarRota, podeRestaurar } from "@/lib/estadoF5";

type Mapa = Record<string, [number, number]>;

const JANELA = "janela";
const chaveDe = (caminho: string) => `f5-rolagem:${caminho}`;
const raizPagina = () => document.querySelector<HTMLElement>("[data-pagina]");
const perto = (a: number, b: number) => Math.abs(a - b) <= 1;

/**
 * Rolagem da página e de tudo que rola dentro dela (tabelas, colunas do kanban, listas) volta no F5.
 * Diálogos e menus ficam fora (abrem fora de [data-pagina]). Regras do F5 em src/lib/estadoF5.ts.
 */
export function RestaurarRolagem() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const mapa = useRef<Mapa>({});
  const restaurando = useRef(false);
  const parar = useRef<() => void>(() => {});

  // Grava a posição de cada coisa que rola (um pouco depois de parar de rolar)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const aoRolar = (e: Event) => {
      if (restaurando.current) return; // a própria restauração rola: não grava por cima do alvo
      const alvo = e.target;
      let chave: string | null;
      let pos: [number, number];
      if (alvo === document || alvo === document.documentElement) {
        chave = JANELA;
        pos = [window.scrollY, window.scrollX];
      } else if (alvo instanceof HTMLElement) {
        const raiz = raizPagina();
        chave = raiz ? caminhoDoElemento(alvo, raiz) : null;
        pos = [alvo.scrollTop, alvo.scrollLeft];
      } else return;
      if (!chave) return;
      if (pos[0] || pos[1]) mapa.current[chave] = pos;
      else delete mapa.current[chave];
      clearTimeout(timer);
      const caminho = window.location.pathname;
      timer = setTimeout(() => gravarSessao(chaveDe(caminho), mapa.current), 150);
    };
    document.addEventListener("scroll", aoRolar, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("scroll", aoRolar, { capture: true });
    };
  }, []);

  useEffect(() => {
    marcarRota(pathname);
    parar.current();

    let salvo: Mapa = {};
    if (podeRestaurar()) {
      try {
        salvo = JSON.parse(lerSessao(chaveDe(pathname)) ?? "{}") ?? {};
      } catch {
        salvo = {};
      }
    }
    mapa.current = { ...salvo };
    const pendentes = Object.entries(salvo);
    if (!pendentes.length) {
      // Visita nova (ou F5 sem rolagem salva): começa do topo e esquece a posição de uma visita antiga
      apagarSessao(chaveDe(pathname));
      return;
    }

    // F5: os dados chegam depois da tela (e às vezes a tela recarrega um pedaço e a rolagem dele zera),
    // então reaplica a posição durante 8 s. Para na hora se o André rolar, clicar ou digitar.
    restaurando.current = true;
    const inicio = Date.now();
    const intervalo = setInterval(() => {
      const raiz = raizPagina();
      for (const [chave, [topo, esquerda]] of pendentes) {
        if (chave === JANELA) {
          if (!perto(window.scrollY, topo) || !perto(window.scrollX, esquerda)) window.scrollTo(esquerda, topo);
          continue;
        }
        const el = raiz ? acharElemento(raiz, chave) : null;
        if (!el) continue;
        if (!perto(el.scrollTop, topo)) el.scrollTop = topo;
        if (!perto(el.scrollLeft, esquerda)) el.scrollLeft = esquerda;
      }
      if (Date.now() - inicio > 8_000) terminar();
    }, 125);
    const eventos = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    function terminar() {
      clearInterval(intervalo);
      for (const ev of eventos) window.removeEventListener(ev, terminar, true);
      restaurando.current = false;
      parar.current = () => {};
    }
    for (const ev of eventos) window.addEventListener(ev, terminar, { capture: true, passive: true });
    parar.current = terminar;
    return terminar;
  }, [pathname]);

  return null;
}
