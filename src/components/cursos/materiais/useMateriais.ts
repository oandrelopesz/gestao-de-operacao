import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchMateriais } from "@/lib/cursoMateriais";
import type { Material } from "@/lib/cursoMateriaisArvore";

/** Roda `fn` no máximo uma vez por janela de 300 ms (uma subida de pasta dispara dezenas de eventos). */
function useAgendador(fn: () => void) {
  const ref = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => () => { if (ref.current) clearTimeout(ref.current); }, []);
  return useCallback(() => {
    if (ref.current) return;
    ref.current = setTimeout(() => { ref.current = null; fnRef.current(); }, 300);
  }, []);
}

/** Materiais de um curso, atualizados em tempo real. */
export function useMateriais(cursoId: string) {
  const [materiais, setMateriais] = useState<Material[]>([]);
  const [carregando, setCarregando] = useState(true);

  const recarregar = useCallback(async () => {
    try {
      setMateriais(await fetchMateriais(cursoId));
    } catch {
      toast.error("Não consegui carregar os materiais do curso.");
    } finally {
      setCarregando(false);
    }
  }, [cursoId]);

  const agendar = useAgendador(() => { void recarregar(); });

  useEffect(() => {
    setCarregando(true);
    void recarregar();
    const canal = supabase
      .channel(`curso-materiais-${cursoId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "curso_materiais", filter: `curso_id=eq.${cursoId}` }, agendar)
      .subscribe();
    // Aba escondida pode ter perdido eventos: ao voltar, recarrega
    const aoVoltar = () => { if (document.visibilityState === "visible") void recarregar(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { document.removeEventListener("visibilitychange", aoVoltar); void supabase.removeChannel(canal); };
  }, [cursoId, recarregar, agendar]);

  return { materiais, carregando, recarregar };
}

/** Bytes de todos os arquivos de todos os cursos (para a barra contra os 10 GB do R2), em tempo real. */
export function useTotalR2(): number {
  const [total, setTotal] = useState(0);
  const calcular = useCallback(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase.from("curso_materiais" as never) as any).select("tamanho").eq("tipo", "arquivo");
    setTotal(((data ?? []) as { tamanho: number | null }[]).reduce((s, x) => s + (x.tamanho ?? 0), 0));
  }, []);
  const agendar = useAgendador(() => { void calcular(); });
  useEffect(() => {
    void calcular();
    const canal = supabase
      .channel("curso-materiais-total")
      .on("postgres_changes", { event: "*", schema: "public", table: "curso_materiais" }, agendar)
      .subscribe();
    return () => { void supabase.removeChannel(canal); };
  }, [calcular, agendar]);
  return total;
}
