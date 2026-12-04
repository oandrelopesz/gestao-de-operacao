import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { urlFixa } from "@/lib/r2";
import { EditorBlocos, blocosIncompletos } from "@/components/relatorios/EditorBlocos";
import { salvarSequenciaCliente, sequenciaDaAgencia, sequenciaDoCliente, type BlocoEnvio, type ModoSequencia } from "@/lib/relatoriosApi";

const MODOS: { v: ModoSequencia; t: string }[] = [{ v: "agencia", t: "Da agência" }, { v: "propria", t: "Própria" }, { v: "nenhuma", t: "Só o relatório" }];

/* Mensagens que saem com o relatório deste cliente: vê o que está valendo e troca só para ele. Não envia nada. */
export function SequenciaCliente({ clienteId, agencia, modoInicial, temDestino, onSalvo }: { clienteId: string; agencia: string; modoInicial: ModoSequencia; temDestino: boolean; onSalvo: () => void }) {
  const [modo, setModo] = useState<ModoSequencia>(modoInicial);
  const [salvoComo, setSalvoComo] = useState<ModoSequencia>(modoInicial);
  const [blocos, setBlocos] = useState<BlocoEnvio[]>([{ tipo: "relatorio" }]);
  const [daAgencia, setDaAgencia] = useState<BlocoEnvio[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    Promise.all([sequenciaDaAgencia(agencia), sequenciaDoCliente(clienteId)])
      .then(([ag, pr]) => { if (!vivo) return; setDaAgencia(ag); setBlocos(pr ?? ag); })
      .catch(() => toast.error("Não foi possível carregar a sequência."))
      .finally(() => vivo && setCarregando(false));
    return () => { vivo = false; };
  }, [clienteId, agencia]);

  const salvar = async () => {
    if (modo === "propria" && blocosIncompletos(blocos)) return void toast.error("Há bloco vazio: preencha o texto ou escolha a imagem.");
    setOcupado(true);
    try { await salvarSequenciaCliente(clienteId, modo, blocos); setSalvoComo(modo); onSalvo(); toast.success("Mensagens deste cliente salvas"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setOcupado(false); }
  };

  const ver = modo === "agencia" ? daAgencia : [{ tipo: "relatorio" } as BlocoEnvio];
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-sm font-medium">Mensagens do envio</span>
        {MODOS.map((m) => (
          <button key={m.v} type="button" onClick={() => setModo(m.v)} className={cn("rounded-full border px-2.5 py-0.5 text-xs", modo === m.v ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{m.t}</button>
        ))}
      </div>
      {!temDestino && <p className="text-xs text-amber-600 dark:text-amber-400">Escolha o grupo em Configurações do cliente para poder trocar.</p>}
      {carregando ? <p className="text-sm text-muted-foreground"><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Carregando…</p>
        : modo === "propria" ? <div className="max-h-[30vh] space-y-2 overflow-y-auto"><EditorBlocos blocos={blocos} setBlocos={setBlocos} /></div>
        : (
          <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg bg-muted/50 p-2">
            {ver.map((b, i) => (
              <div key={i} className="max-w-[92%] rounded-lg rounded-tl-none border bg-background p-2 text-sm shadow-sm">
                {b.tipo === "texto" && <p className="whitespace-pre-line">{b.texto}</p>}
                {b.tipo === "imagem" && (<>{b.imagem_caminho && <img src={urlFixa("arquivos", b.imagem_caminho)} alt="" className="mb-1 max-h-24 rounded" />}{b.legenda && <p className="whitespace-pre-line">{b.legenda}</p>}</>)}
                {b.tipo === "relatorio" && <p className="flex items-center gap-1.5 text-muted-foreground"><FileText className="h-4 w-4" />Relatório da semana</p>}
              </div>
            ))}
          </div>
        )}
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" disabled={ocupado || carregando || !temDestino || (modo === salvoComo && modo !== "propria")} onClick={() => void salvar()}>Salvar para este cliente</Button>
        {modo === "agencia" && <span className="text-xs text-muted-foreground">Vale a sequência de {agencia}; edite em Sequência.</span>}
      </div>
    </div>
  );
}
