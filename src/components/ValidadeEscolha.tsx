import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { VALIDADE_MAX } from "@/lib/transcritorTexto";

/** Escolha de 1 a 15 dias a partir de agora (renovável). */
export function ValidadeEscolha({ onAplicar, children }: { onAplicar: (dias: number) => Promise<void>; children: React.ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const [dias, setDias] = useState("3");
  const [salvando, setSalvando] = useState(false);
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-60 space-y-3" align="end">
        <p className="text-sm font-medium">Manter por quanto tempo?</p>
        <Select value={dias} onValueChange={setDias}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {Array.from({ length: VALIDADE_MAX }, (_, i) => i + 1).map((d) => (
              <SelectItem key={d} value={String(d)}>{d} {d === 1 ? "dia" : "dias"} a partir de agora</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-[11px] text-muted-foreground">Depois disso é apagada de vez (sem lixeira). Dá para renovar de novo quando quiser.</p>
        <Button size="sm" className="w-full" disabled={salvando}
          onClick={async () => { setSalvando(true); try { await onAplicar(Number(dias)); setAberto(false); } finally { setSalvando(false); } }}>
          {salvando ? <Loader2 size={14} className="animate-spin" /> : "Aplicar"}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
