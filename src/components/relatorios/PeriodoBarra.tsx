import { CalendarDays, ChevronDown, ChevronRight } from "lucide-react";
import { Label } from "@/components/ui/label";
import { ATALHOS, MODOS, comparativo, dd, hojeSP, intervaloAtalho, type Atalho, type Modo } from "@/lib/relatoriosPeriodo";
import { cn } from "@/lib/utils";

export interface PeriodoEstado { ini: string; fim: string; atalho: Atalho | null; modo: Modo; custom: [string, string] }

export function periodoInicial(): PeriodoEstado {
  const hoje = hojeSP();
  const [ini, fim] = intervaloAtalho("Últimos 7 dias", hoje);
  return { ini, fim, atalho: "Últimos 7 dias", modo: "Período anterior equivalente", custom: comparativo(ini, fim, "Período anterior equivalente") };
}

/** Período salvo antes de um F5: com atalho ("Últimos 7 dias"), as datas são recalculadas para hoje. */
export function periodoAtualizado(p: PeriodoEstado): PeriodoEstado {
  if (!p.atalho) return p;
  const [ini, fim] = intervaloAtalho(p.atalho, hojeSP());
  return { ...p, ini, fim };
}

const campo = "h-9 rounded-md border border-input bg-background px-2.5 text-sm";

export function PeriodoBarra({ valor, onChange, compIni, compFim }: { valor: PeriodoEstado; onChange: (p: PeriodoEstado) => void; compIni: string; compFim: string }) {
  const { ini, fim, atalho, modo, custom } = valor;
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <CalendarDays className="mr-1 h-4 w-4 text-muted-foreground" />
        {ATALHOS.map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => { const [i, f] = intervaloAtalho(a, hojeSP()); onChange({ ...valor, ini: i, fim: f, atalho: a }); }}
            className={cn("rounded-md border px-2.5 py-1 text-sm", atalho === a ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted")}
          >
            {a}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label className="block text-xs" htmlFor="rel-de">De</Label>
          <input id="rel-de" type="date" className={campo} value={ini} onChange={(e) => e.target.value && onChange({ ...valor, ini: e.target.value, atalho: null })} />
        </div>
        <div className="space-y-1">
          <Label className="block text-xs" htmlFor="rel-ate">Até</Label>
          <input id="rel-ate" type="date" className={campo} value={fim} onChange={(e) => e.target.value && onChange({ ...valor, fim: e.target.value, atalho: null })} />
        </div>
        <div className="space-y-1">
          <Label className="block text-xs" htmlFor="rel-comp">Compara com</Label>
          <div className="relative">
            <select id="rel-comp" className={cn(campo, "block min-w-64 appearance-none !h-9 !min-h-0 !py-0 !pl-2.5 !pr-9")} value={modo} onChange={(e) => onChange({ ...valor, modo: e.target.value as Modo })}>
              {MODOS.map((m) => <option key={m}>{m}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          </div>
        </div>
        {modo === "Escolher datas" && (
          <>
            <div className="space-y-1">
              <Label className="block text-xs" htmlFor="rel-cde">De</Label>
              <input id="rel-cde" type="date" className={campo} value={custom[0]} onChange={(e) => e.target.value && onChange({ ...valor, custom: [e.target.value, custom[1]] })} />
            </div>
            <div className="space-y-1">
              <Label className="block text-xs" htmlFor="rel-cate">Até</Label>
              <input id="rel-cate" type="date" className={campo} value={custom[1]} onChange={(e) => e.target.value && onChange({ ...valor, custom: [custom[0], e.target.value] })} />
            </div>
          </>
        )}
        <p className="pb-2 text-sm text-muted-foreground">
          {dd(ini)} a {dd(fim)} <ChevronRight className="inline h-3 w-3" /> compara com {dd(compIni)} a {dd(compFim)}
        </p>
      </div>
    </div>
  );
}
