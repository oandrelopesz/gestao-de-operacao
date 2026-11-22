import { useCallback, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { enviarLote, type ItemEnvio } from "@/lib/cursoMateriais";
import type { Material } from "@/lib/cursoMateriaisArvore";

/** Estado do envio em lote (arquivos soltos, ZIP ou pasta inteira). */
export function usePainelEnvio(cursoId: string, materiais: Material[]) {
  const [mapa, setMapa] = useState<Record<string, ItemEnvio>>({});
  const [ocupado, setOcupado] = useState(false);
  const falhasRef = useRef<File[]>([]);
  const materiaisRef = useRef(materiais);
  materiaisRef.current = materiais;

  const rodar = useCallback(async (arquivos: File[], parentId: string | null) => {
    if (!arquivos.length) return;
    setOcupado(true);
    setMapa({});
    try {
      const { ok, falhas } = await enviarLote({
        cursoId, parentId, arquivos, materiais: materiaisRef.current,
        onItem: (i) => setMapa((m) => ({ ...m, [i.id]: i })),
      });
      falhasRef.current = falhas;
      if (falhas.length) toast.error(`${ok} enviados, ${falhas.length} com erro.`);
      else toast.success(ok === 1 ? "1 arquivo enviado." : `${ok} arquivos enviados.`);
    } catch (e) {
      toast.error((e as Error)?.message || "Falha no envio.");
    } finally {
      setOcupado(false);
    }
  }, [cursoId]);

  return {
    itens: Object.values(mapa),
    ocupado,
    temFalha: !ocupado && falhasRef.current.length > 0 && Object.values(mapa).some((i) => i.estado === "erro"),
    enviar: rodar,
    tentarDeNovo: (parentId: string | null) => rodar(falhasRef.current, parentId),
    limpar: () => { falhasRef.current = []; setMapa({}); },
  };
}

export function PainelEnvio({ itens, ocupado, temFalha, onTentarDeNovo, onLimpar }: {
  itens: ItemEnvio[]; ocupado: boolean; temFalha: boolean; onTentarDeNovo: () => void; onLimpar: () => void;
}) {
  if (!itens.length) return null;
  const feitos = itens.filter((i) => i.estado === "ok").length;
  const erros = itens.filter((i) => i.estado === "erro").length;
  return (
    <div className="rounded-lg border bg-card p-3 text-sm">
      <div className="mb-2 flex items-center gap-2">
        {ocupado ? <Loader2 size={14} className="animate-spin" /> : erros ? <AlertCircle size={14} className="text-destructive" /> : <CheckCircle2 size={14} className="text-emerald-500" />}
        <span className="font-medium">{ocupado ? `Enviando… ${feitos}/${itens.length}` : `${feitos} enviados${erros ? `, ${erros} com erro` : ""}`}</span>
        <div className="ml-auto flex gap-1.5">
          {temFalha && <Button size="sm" variant="outline" onClick={onTentarDeNovo}>Tentar de novo</Button>}
          {!ocupado && <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onLimpar} title="Fechar"><X size={14} /></Button>}
        </div>
      </div>
      <ul className="max-h-40 space-y-1 overflow-auto">
        {itens.map((i) => (
          <li key={i.id} className="flex items-center gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate">{i.nome}</span>
            {i.estado === "erro" ? <span className="text-destructive">{i.erro}</span>
              : i.estado === "ok" ? <CheckCircle2 size={12} className="text-emerald-500" />
              : <span className="w-24"><span className="block h-1.5 overflow-hidden rounded bg-muted"><span className="block h-full bg-primary transition-all" style={{ width: `${Math.round(i.fracao * 100)}%` }} /></span></span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
