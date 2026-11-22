import { HardDrive } from "lucide-react";
import { R2_GRATIS_BYTES, formatarTamanhoGrande, fracaoDoR2 } from "@/lib/cursoMateriaisArvore";

/** Espaço deste curso e o total de todos os cursos contra os 10 GB grátis do R2 (atualiza em tempo real). */
export function ConsumoR2({ cursoBytes, totalBytes }: { cursoBytes: number; totalBytes: number }) {
  const f = fracaoDoR2(totalBytes);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5"><HardDrive size={13} /> Este curso: <strong className="text-foreground">{formatarTamanhoGrande(cursoBytes)}</strong></span>
      <span className="flex items-center gap-2">
        Todos os cursos: <strong className="text-foreground">{formatarTamanhoGrande(totalBytes)}</strong> de {formatarTamanhoGrande(R2_GRATIS_BYTES)}
        <span className="block h-1.5 w-28 overflow-hidden rounded bg-muted" role="progressbar" aria-valuenow={Math.round(f * 100)} aria-valuemin={0} aria-valuemax={100}>
          <span className={`block h-full transition-all ${f > 0.9 ? "bg-red-500" : f > 0.7 ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${Math.max(f * 100, totalBytes > 0 ? 1 : 0)}%` }} />
        </span>
      </span>
    </div>
  );
}
