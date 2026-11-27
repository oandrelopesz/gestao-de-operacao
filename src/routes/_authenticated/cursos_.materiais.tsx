import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, FolderOpen, GripVertical } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { corDaCategoria } from "@/lib/cursoCategorias";
import { formatarTamanhoGrande } from "@/lib/cursoMateriaisArvore";
import { moverNaOrdem, ordemPersonalizadaDe, ordenarCursos, type CursoOrdenavel, type ModoOrdem } from "@/lib/cursosOrdem";
import { useTotalR2 } from "@/components/cursos/materiais/useMateriais";
import { ConsumoR2 } from "@/components/cursos/materiais/ConsumoR2";
import { useEstadoF5 } from "@/lib/estadoF5";

export const Route = createFileRoute("/_authenticated/cursos_/materiais")({ component: HubMateriais });

interface CursoHub extends CursoOrdenavel {
  curso_categorias?: { nome: string; cor: string | null } | null;
}
type Agregado = Record<string, { qtd: number; bytes: number }>;

const CHAVE_ORDEM = "materiais.ordem";
const MODOS: { id: ModoOrdem; label: string }[] = [
  { id: "alfabetica", label: "A–Z" },
  { id: "adicao", label: "Ordem de adição" },
  { id: "personalizada", label: "Personalizada" },
];

function lerModo(): ModoOrdem {
  try {
    const v = localStorage.getItem(CHAVE_ORDEM);
    if (v === "alfabetica" || v === "adicao" || v === "personalizada") return v;
  } catch { /* sem localStorage: usa o padrão */ }
  return "alfabetica";
}

// As colunas novas ainda não estão nos tipos gerados do Supabase.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tCursos = () => supabase.from("cursos") as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tMateriais = () => supabase.from("curso_materiais" as never) as any;

function HubMateriais() {
  const navigate = useNavigate();
  const totalR2 = useTotalR2();
  const [cursos, setCursos] = useState<CursoHub[]>([]);
  const [agregado, setAgregado] = useState<Agregado>({});
  const [carregando, setCarregando] = useState(true);
  const [modo, setModo] = useState<ModoOrdem>(lerModo);
  const [soAssistindo, setSoAssistindo] = useEstadoF5("assistindo", false);
  const [arrastandoId, setArrastandoId] = useState<string | null>(null);
  const salvando = useRef(false);

  const carregar = useCallback(async () => {
    if (salvando.current) return; // evita sobrescrever a ordem otimista com o eco do Realtime
    const [c, m] = await Promise.all([
      tCursos().select("id, nome, created_at, ordem_materiais, em_andamento, curso_categorias(nome, cor)"),
      tMateriais().select("curso_id, tipo, tamanho").neq("tipo", "pasta"),
    ]);
    if (c.error) { toast.error("Não consegui carregar os cursos."); setCarregando(false); return; }
    setCursos((c.data ?? []) as CursoHub[]);
    const ag: Agregado = {};
    for (const r of (m.data ?? []) as { curso_id: string; tipo: string; tamanho: number | null }[]) {
      const a = (ag[r.curso_id] ??= { qtd: 0, bytes: 0 });
      a.qtd += 1;
      if (r.tipo === "arquivo") a.bytes += r.tamanho ?? 0;
    }
    setAgregado(ag);
    setCarregando(false);
  }, []);

  useEffect(() => {
    void carregar();
    let t: ReturnType<typeof setTimeout> | null = null;
    const agendar = () => { if (!t) t = setTimeout(() => { t = null; void carregar(); }, 300); };
    const canal = supabase
      .channel("hub-materiais")
      .on("postgres_changes", { event: "*", schema: "public", table: "cursos" }, agendar)
      .on("postgres_changes", { event: "*", schema: "public", table: "curso_materiais" }, agendar)
      .subscribe();
    return () => { if (t) clearTimeout(t); void supabase.removeChannel(canal); };
  }, [carregar]);

  const escolherModo = (m: ModoOrdem) => {
    setModo(m);
    try { localStorage.setItem(CHAVE_ORDEM, m); } catch { /* ignora */ }
  };

  const visiveis = useMemo(
    () => ordenarCursos(cursos, modo).filter((c) => !soAssistindo || c.em_andamento),
    [cursos, modo, soAssistindo],
  );

  async function gravarOrdem(ids: string[]) {
    const anterior = cursos;
    // Cursos fora da lista visível (filtro) vão para depois, mantendo a ordem relativa
    const visto = new Set(ids);
    const completa = [...ids, ...ordemPersonalizadaDe(cursos).filter((id) => !visto.has(id))];
    const pos = new Map(completa.map((id, i) => [id, i]));
    setCursos(cursos.map((c) => ({ ...c, ordem_materiais: pos.get(c.id) ?? c.ordem_materiais })));
    salvando.current = true;
    try {
      // ponytail: um update por curso em paralelo (o PostgREST não faz update em lote com valores diferentes); RPC se passar de ~100 cursos
      const rs = await Promise.all(completa.map((id, i) => tCursos().update({ ordem_materiais: i }).eq("id", id)));
      const falha = rs.find((r: { error: unknown }) => r.error);
      if (falha) throw falha.error;
    } catch {
      setCursos(anterior);
      toast.error("Não consegui salvar a nova ordem.");
    } finally {
      salvando.current = false;
    }
  }

  const mover = (id: string, destino: string) => {
    if (id === destino) return;
    void gravarOrdem(moverNaOrdem(visiveis.map((c) => c.id), id, destino));
  };

  async function alternarAssistindo(c: CursoHub) {
    const novo = !c.em_andamento;
    setCursos((l) => l.map((x) => (x.id === c.id ? { ...x, em_andamento: novo } : x)));
    const { error } = await tCursos().update({ em_andamento: novo }).eq("id", c.id);
    if (error) {
      setCursos((l) => l.map((x) => (x.id === c.id ? { ...x, em_andamento: !novo } : x)));
      toast.error("Não consegui atualizar o curso.");
    }
  }

  const personalizada = modo === "personalizada";

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Button variant="ghost" size="sm" className="-ml-2 gap-1.5" onClick={() => navigate({ to: "/cursos" })}><ArrowLeft size={14} /> Cursos</Button>
        <h1 className="text-2xl font-bold tracking-tight">Materiais dos cursos</h1>
        <ConsumoR2 cursoBytes={Object.values(agregado).reduce((s, a) => s + a.bytes, 0)} totalBytes={totalR2} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {MODOS.map((m) => (
          <Button key={m.id} size="sm" variant={modo === m.id ? "default" : "outline"} onClick={() => escolherModo(m.id)} aria-pressed={modo === m.id}>
            {m.label}
          </Button>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <Button size="sm" variant={soAssistindo ? "default" : "outline"} onClick={() => setSoAssistindo((v) => !v)} aria-pressed={soAssistindo}>
          Só assistindo
        </Button>
      </div>

      {carregando ? (
        <p className="text-sm text-muted-foreground">Carregando cursos...</p>
      ) : visiveis.length === 0 ? (
        <p className="text-sm text-muted-foreground">{soAssistindo ? "Nenhum curso em andamento." : "Nenhum curso cadastrado."}</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visiveis.map((c, i) => {
            const ag = agregado[c.id] ?? { qtd: 0, bytes: 0 };
            const cat = c.curso_categorias?.nome ? { label: c.curso_categorias.nome, hex: corDaCategoria(c.curso_categorias.cor) } : null;
            return (
              <Card
                key={c.id}
                draggable={personalizada}
                onDragStart={(e) => { setArrastandoId(c.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.id); }}
                onDragOver={(e) => { if (personalizada && arrastandoId) e.preventDefault(); }}
                onDrop={(e) => { e.preventDefault(); if (arrastandoId) mover(arrastandoId, c.id); setArrastandoId(null); }}
                onDragEnd={() => setArrastandoId(null)}
                className={cn(
                  "overflow-hidden transition-all duration-300",
                  c.em_andamento ? "border-emerald-500/40 bg-emerald-500/5 shadow-sm" : "opacity-75",
                  arrastandoId === c.id && "opacity-40",
                )}
              >
                <CardHeader className="space-y-0 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-base font-bold leading-tight">{c.nome}</h3>
                      <div className="flex flex-wrap items-center gap-1">
                        {cat && <Badge className="h-5 border-transparent text-[10px] text-white" style={{ backgroundColor: cat.hex }}>{cat.label}</Badge>}
                        {c.em_andamento && (
                          <Badge className="h-5 border-transparent bg-emerald-600 text-[10px] font-semibold text-white hover:bg-emerald-600">Assistindo</Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {personalizada && (
                        <>
                          <GripVertical size={16} className="hidden cursor-grab text-muted-foreground md:block" aria-hidden />
                          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Subir ${c.nome}`} disabled={i === 0} onClick={() => mover(c.id, visiveis[i - 1].id)}><ArrowUp size={14} /></Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Descer ${c.nome}`} disabled={i === visiveis.length - 1} onClick={() => mover(c.id, visiveis[i + 1].id)}><ArrowDown size={14} /></Button>
                        </>
                      )}
                      <Switch
                        checked={!!c.em_andamento}
                        onCheckedChange={() => void alternarAssistindo(c)}
                        aria-label={`Assistindo: ${c.nome}`}
                        className="data-[state=checked]:bg-emerald-500"
                      />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 px-4 pb-4 pt-0">
                  <p className="text-xs text-muted-foreground">
                    {ag.qtd} {ag.qtd === 1 ? "material" : "materiais"} · {formatarTamanhoGrande(ag.bytes)}
                  </p>
                  <Button variant="outline" size="sm" className="w-full gap-2" onClick={() => navigate({ to: "/cursos/$id", params: { id: c.id } })}>
                    <FolderOpen size={14} /> Abrir materiais
                  </Button>
                  <Link to="/cursos" className="block text-xs text-muted-foreground underline-offset-2 hover:underline">Ver na aba Cursos</Link>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
