import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { SugestaoSemana } from "@/lib/relatoriosApi";

/** Sugestão da IA editável antes de aprovar. Controlado: o pai guarda `valor`. Campo ausente em `valor` não aparece. */
export function SugestaoIA({ titulo, valor, onMudar, onAprovar, onDescartar, rotuloDescartar = "Descartar", ocupado, onOutra }: {
  titulo: string; valor: SugestaoSemana; onMudar: (v: SugestaoSemana) => void; onAprovar: (v: SugestaoSemana) => void; onDescartar: () => void;
  rotuloDescartar?: string; ocupado?: boolean; onOutra?: () => void;
}) {
  const limpo = (): SugestaoSemana => ({
    ...(valor.texto !== undefined && { texto: valor.texto.trim() }),
    ...(valor.proximos !== undefined && { proximos: valor.proximos.map((p) => p.trim().replace(/^[-•]\s*/, "")).filter(Boolean) }),
    ...(valor.fechamento !== undefined && { fechamento: valor.fechamento.trim() }),
  });
  const vazio = (valor.texto !== undefined && !valor.texto.trim()) || (valor.proximos !== undefined && !limpo().proximos?.length);
  return (
    <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-2.5">
      <p className="text-xs font-medium text-muted-foreground">{titulo} (pode editar antes de aprovar)</p>
      {valor.texto !== undefined && <Textarea rows={3} value={valor.texto} aria-label="Texto da semana sugerido" onChange={(e) => onMudar({ ...valor, texto: e.target.value })} />}
      {valor.proximos !== undefined && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Recomendações e Próximos Passos (um por linha)</p>
          <Textarea rows={4} value={valor.proximos.join("\n")} aria-label="Próximos passos sugeridos" onChange={(e) => onMudar({ ...valor, proximos: e.target.value.split("\n") })} />
        </div>
      )}
      {valor.fechamento !== undefined && <Input value={valor.fechamento} aria-label="Frase final sugerida" onChange={(e) => onMudar({ ...valor, fechamento: e.target.value })} />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={vazio} onClick={() => onAprovar(limpo())}>Aprovar mudança</Button>
        {onOutra && <Button type="button" size="sm" variant="outline" disabled={ocupado} onClick={onOutra}>Gerar outra</Button>}
        <Button type="button" size="sm" variant="ghost" onClick={onDescartar}>{rotuloDescartar}</Button>
      </div>
    </div>
  );
}
