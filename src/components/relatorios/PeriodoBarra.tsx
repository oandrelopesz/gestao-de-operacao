import { useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { CalendarDays, Check, ChevronDown, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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

const paraData = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const paraIso = (d: Date) => format(d, "yyyy-MM-dd");
const item = "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted";

/** Calendário de intervalo (como no Meta e no Google): o 1º clique marca o início, o 2º o fim; só aplica no botão. */
function Intervalo({ valor, onAplicar, onVoltar }: { valor: [string, string]; onAplicar: (v: [string, string]) => void; onVoltar?: () => void }) {
  const [r, setR] = useState<DateRange | undefined>({ from: paraData(valor[0]), to: paraData(valor[1]) });
  const doisMeses = typeof window !== "undefined" && window.innerWidth >= 768;
  const fim = paraData(valor[1]);
  return (
    <div>
      <Calendar
        mode="range" locale={ptBR} selected={r} onSelect={setR} resetOnSelect numberOfMonths={doisMeses ? 2 : 1}
        defaultMonth={doisMeses ? new Date(fim.getFullYear(), fim.getMonth() - 1, 1) : fim}
        disabled={{ after: paraData(hojeSP()) }}
      />
      <div className="flex items-center gap-2 border-t p-2">
        {onVoltar && <Button variant="ghost" size="sm" onClick={onVoltar}><ChevronLeft className="mr-1 h-4 w-4" />Voltar</Button>}
        <span className="text-sm text-muted-foreground">{r?.from ? `${dd(paraIso(r.from))} a ${dd(paraIso(r.to ?? r.from))}` : "Escolha o início"}</span>
        <Button size="sm" className="ml-auto" disabled={!r?.from} onClick={() => r?.from && onAplicar([paraIso(r.from), paraIso(r.to ?? r.from)])}>Aplicar</Button>
      </div>
    </div>
  );
}

const campo = "flex h-9 w-full items-center gap-2 rounded-md border border-input bg-background px-2.5 text-sm";

export function PeriodoBarra({ valor, onChange, compIni, compFim }: { valor: PeriodoEstado; onChange: (p: PeriodoEstado) => void; compIni: string; compFim: string }) {
  const { ini, fim, atalho, modo, custom } = valor;
  const [aberto, setAberto] = useState(false);
  const [personalizar, setPersonalizar] = useState(false);
  const [abertoComp, setAbertoComp] = useState(false);
  // Faixa de uma linha (como no Meta e no Google Ads): resumo à esquerda, período e comparação à direita.
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card/40 px-3 py-2">
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm">
        <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="whitespace-nowrap font-medium">Período do relatório</span>
        {modo !== "Escolher datas" && <span className="whitespace-nowrap text-muted-foreground">· comparando com {dd(compIni)} a {dd(compFim)}</span>}
      </p>
      <div className="flex w-full flex-col gap-2 sm:ml-auto sm:w-auto sm:flex-row sm:items-center">
        <Popover open={aberto} onOpenChange={(o) => { setAberto(o); if (!o) setPersonalizar(false); }}>
          <PopoverTrigger asChild>
            <button type="button" className={cn(campo, "sm:w-auto")} aria-label="Período do relatório">
              <span className="truncate font-medium">{atalho ?? "Personalizado"}</span>
              <span className="shrink-0 text-muted-foreground">{dd(ini)} a {dd(fim)}</span>
              <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className={cn("p-1", personalizar ? "w-auto" : "w-56")}>
            {personalizar ? (
              <Intervalo valor={[ini, fim]} onVoltar={() => setPersonalizar(false)} onAplicar={([i, f]) => { onChange({ ...valor, ini: i, fim: f, atalho: null }); setAberto(false); setPersonalizar(false); }} />
            ) : (
              <div>
                {ATALHOS.map((a) => (
                  <button key={a} type="button" className={item} onClick={() => { const [i, f] = intervaloAtalho(a, hojeSP()); onChange({ ...valor, ini: i, fim: f, atalho: a }); setAberto(false); }}>
                    <Check className={cn("h-4 w-4", atalho !== a && "invisible")} />{a}
                  </button>
                ))}
                <div className="my-1 border-t" />
                <button type="button" className={item} onClick={() => setPersonalizar(true)}>
                  <Check className={cn("h-4 w-4", atalho !== null && "invisible")} />Personalizado
                </button>
              </div>
            )}
          </PopoverContent>
        </Popover>
        <select className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm sm:w-auto" aria-label="Compara com" value={modo} onChange={(e) => onChange({ ...valor, modo: e.target.value as Modo })}>
          {MODOS.map((m) => <option key={m} value={m}>Compara com: {m}</option>)}
        </select>
        {modo === "Escolher datas" && (
          <Popover open={abertoComp} onOpenChange={setAbertoComp}>
            <PopoverTrigger asChild>
              <button type="button" className={cn(campo, "sm:w-auto")} aria-label="Datas da comparação">
                <span>{dd(custom[0])} a {dd(custom[1])}</span>
                <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-auto p-1">
              <Intervalo valor={custom} onAplicar={(c) => { onChange({ ...valor, custom: c }); setAbertoComp(false); }} />
            </PopoverContent>
          </Popover>
        )}
      </div>
    </div>
  );
}
