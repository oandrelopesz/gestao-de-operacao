import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { FileText, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { urlFixa } from "@/lib/r2";
import { EditorBlocos, blocosIncompletos } from "@/components/relatorios/EditorBlocos";
import { useBusca } from "@/lib/useBusca";
import {
  aplicarSequenciaAosClientes, apagarModeloEnvio, listarModelosEnvio, salvarModeloEnvio, salvarSequenciaAgencia, sequenciaDaAgencia,
  type BlocoEnvio, type ClienteRel, type ModeloEnvio,
} from "@/lib/relatoriosApi";

interface Props {
  aberto: boolean;
  onFechar: () => void;
  clientes: ClienteRel[];
  agencias: string[];
  agLabel: (c: ClienteRel) => string;
  agenciaInicial: string;
}

/* Editor da sequência fixa de mensagens: salva por agência, vira modelo com nome e aplica em massa nos clientes. Não envia nada. */
export function SequenciaEnvio({ aberto, onFechar, clientes, agencias, agLabel, agenciaInicial }: Props) {
  const [agencia, setAgencia] = useState(agenciaInicial !== "Todas" ? agenciaInicial : agencias[0] ?? "");
  const [blocos, setBlocos] = useState<BlocoEnvio[]>([{ tipo: "relatorio" }]);
  const [carregando, setCarregando] = useState(false);
  const [modelos, setModelos] = useState<ModeloEnvio[]>([]);
  const [modeloId, setModeloId] = useState("");
  const [nomeModelo, setNomeModelo] = useState("");
  const [filtroAp, setFiltroAp] = useState("Todas");
  const [buscaAp, setBuscaAp] = useState("");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const recarregarModelos = () => listarModelosEnvio().then(setModelos).catch(() => toast.error("Não foi possível carregar os modelos."));

  useEffect(() => {
    if (!aberto) return;
    setAgencia(agenciaInicial !== "Todas" ? agenciaInicial : agencias[0] ?? "");
    setMarcados(new Set()); setConfirmando(false); setModeloId(""); setNomeModelo("");
    void recarregarModelos();
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!aberto || !agencia) return;
    setCarregando(true);
    sequenciaDaAgencia(agencia).then(setBlocos).catch(() => toast.error("Não foi possível carregar a sequência.")).finally(() => setCarregando(false));
  }, [aberto, agencia]);

  const incompleto = blocosIncompletos(blocos);
  const guardar = async (fn: () => Promise<void>, ok: string) => {
    if (incompleto) return void toast.error("Há bloco vazio: preencha o texto ou escolha a imagem.");
    setOcupado(true);
    try { await fn(); toast.success(ok); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setOcupado(false); }
  };

  const salvarModelo = () => guardar(async () => {
    const nome = nomeModelo.trim(); if (!nome) throw new Error("Dê um nome ao modelo.");
    const existente = modelos.find((m) => m.nome.toLowerCase() === nome.toLowerCase());
    await salvarModeloEnvio(nome, blocos, existente?.id);
    await recarregarModelos();
  }, "Modelo salvo");

  const listaAp = useMemo(() => clientes.filter((c) => filtroAp === "Todas" || agLabel(c) === filtroAp), [clientes, filtroAp, agLabel]);
  const resultadoAp = useBusca(listaAp, buscaAp, (c) => [c.nome]).itens;
  const todosMarcados = resultadoAp.length > 0 && resultadoAp.every((c) => marcados.has(c.id));
  const alternar = (id: string) => { setConfirmando(false); setMarcados((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }); };
  const alternarTodos = () => { setConfirmando(false); setMarcados((s) => { const n = new Set(s); resultadoAp.forEach((c) => (todosMarcados ? n.delete(c.id) : n.add(c.id))); return n; }); };

  const aplicar = () => {
    if (!confirmando) return setConfirmando(true);
    void guardar(async () => { await aplicarSequenciaAosClientes([...marcados], blocos); setConfirmando(false); setMarcados(new Set()); }, `Aplicado a ${marcados.size} cliente${marcados.size === 1 ? "" : "s"}`);
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
        <DialogHeader><DialogTitle>Sequência de mensagens do envio</DialogTitle></DialogHeader>
        <p className="-mt-2 text-sm text-muted-foreground">Fica salva e vale toda semana. O bloco do relatório recebe o texto gerado de cada cliente.</p>

        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-sm text-muted-foreground">Agência</span>
              {agencias.map((a) => (
                <button key={a} type="button" onClick={() => setAgencia(a)} className={cn("rounded-full border px-3 py-1 text-sm", agencia === a ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{a}</button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
              <span className="text-sm text-muted-foreground">Modelo</span>
              <select
                value={modeloId} aria-label="Modelo salvo"
                onChange={(e) => { const m = modelos.find((x) => x.id === e.target.value); setModeloId(e.target.value); if (m) { setBlocos(m.blocos); setNomeModelo(m.nome); setConfirmando(false); } }}
                className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm"
              >
                <option value="">Carregar um modelo…</option>
                {modelos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
              {modeloId && (
                <Button type="button" size="icon" variant="outline" className="h-9 w-9" title="Apagar modelo" aria-label="Apagar modelo"
                  onClick={() => void apagarModeloEnvio(modeloId).then(() => { setModeloId(""); setNomeModelo(""); return recarregarModelos(); }).catch(() => toast.error("Não foi possível apagar."))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>

            <EditorBlocos blocos={blocos} setBlocos={setBlocos} carregando={carregando} />

            <div className="flex flex-wrap items-center gap-2 border-t pt-3">
              <Button type="button" disabled={ocupado || !agencia} onClick={() => void guardar(() => salvarSequenciaAgencia(agencia, blocos), `Sequência de ${agencia} salva`)}>Salvar sequência de {agencia || "—"}</Button>
              <Input value={nomeModelo} onChange={(e) => setNomeModelo(e.target.value)} placeholder="Nome do modelo" className="h-9 w-44" />
              <Button type="button" variant="outline" disabled={ocupado} onClick={() => void salvarModelo()}>Salvar como modelo</Button>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <h3 className="mb-2 text-sm font-medium">Prévia no WhatsApp</h3>
              <div className="space-y-1.5 rounded-lg bg-muted/50 p-3">
                {blocos.map((b, i) => (
                  <div key={i} className="max-w-[92%] rounded-lg rounded-tl-none border bg-background p-2 text-sm shadow-sm">
                    {b.tipo === "texto" && <p className="whitespace-pre-line">{b.texto || <span className="text-muted-foreground">Texto vazio</span>}</p>}
                    {b.tipo === "imagem" && (<>
                      {b.imagem_caminho ? <img src={urlFixa("arquivos", b.imagem_caminho)} alt="" className="mb-1 max-h-32 rounded" /> : <span className="text-muted-foreground">Imagem não escolhida</span>}
                      {b.legenda && <p className="whitespace-pre-line">{b.legenda}</p>}
                    </>)}
                    {b.tipo === "relatorio" && <p className="flex items-center gap-1.5 text-muted-foreground"><FileText className="h-4 w-4" />Relatório da semana do cliente</p>}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border p-3">
              <h3 className="mb-2 text-sm font-medium">Aplicar esta sequência a clientes</h3>
              <div className="mb-2 flex flex-wrap gap-1">
                {["Todas", ...agencias].map((a) => (
                  <button key={a} type="button" onClick={() => setFiltroAp(a)} className={cn("rounded-full border px-2 py-0.5 text-xs", filtroAp === a ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{a}</button>
                ))}
              </div>
              <Input value={buscaAp} onChange={(e) => setBuscaAp(e.target.value)} placeholder="Buscar cliente" className="mb-2 h-8" />
              <label className="mb-1 flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={todosMarcados} onChange={alternarTodos} />Marcar todos da lista ({resultadoAp.length})
              </label>
              <ul className="max-h-48 space-y-0.5 overflow-y-auto">
                {resultadoAp.map((c) => (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-muted">
                      <input type="checkbox" checked={marcados.has(c.id)} onChange={() => alternar(c.id)} />
                      <span className="min-w-0 flex-1 truncate">{c.nome}</span>
                      <span className="text-[10px] text-muted-foreground">{agLabel(c)}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <Button type="button" className="mt-3 w-full" variant={confirmando ? "destructive" : "default"} disabled={ocupado || marcados.size === 0} onClick={aplicar}>
                {confirmando ? `Confirmar: substituir a sequência de ${marcados.size}` : `Aplicar a ${marcados.size} cliente${marcados.size === 1 ? "" : "s"}`}
              </Button>
              <p className="mt-1.5 text-xs text-muted-foreground">Cada cliente marcado passa a ter essa sequência própria, no lugar da da agência.</p>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
