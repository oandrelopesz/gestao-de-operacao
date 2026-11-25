import { useState } from "react";
import { Check, Plus, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NOME_REDE, REDES, type Rede } from "@/lib/relatoriosCalculo";
import { melhorarTexto, type ClienteRel, type ContaRel, type SemanaRel } from "@/lib/relatoriosApi";
import { agenciaBadgeStyle, useAgencias } from "@/lib/agencias";
import { cn } from "@/lib/utils";
import { Logo } from "./Logo";
import { Microfone } from "./Microfone";

const campo = "h-9 rounded-md border border-input bg-background px-2.5 text-sm";
const rotuloAjuste = (r: Rede) => `${r === "google" ? "Conversões" : "Resultado"} (${NOME_REDE[r].replace(" Ads", "")})`;
const numeroDe = (s: string) => Number(s.trim().replace(",", "."));

/** Descrição da semana vale só se foi escrita para a semana do relatório atual. */
export const descricaoValida = (s: SemanaRel | undefined, semanaRef: string) => !!s && s.semana === semanaRef && s.descricao.trim() !== "";

/**
 * Campos da semana de UM cliente (texto, ações urgentes, ajuste de números). Salva ao sair do campo.
 * Estado local começa do que está salvo; para recarregar de fora, remonte o componente (`key`).
 */
export function CamposSemana({ id, semana, semanaRef, ligadas, onSalvar, mostrarAjustes = true }: {
  id: string; semana: SemanaRel | undefined; semanaRef: string; ligadas: Rede[]; onSalvar: (s: SemanaRel) => Promise<void>; mostrarAjustes?: boolean;
}) {
  const atual = semana && semana.semana === semanaRef ? semana : undefined;
  const [descricao, setDescricao] = useState(atual?.descricao ?? "");
  const [acoes, setAcoes] = useState<string[]>(atual?.acoes?.length ? atual.acoes : [""]);
  const [ajustes, setAjustes] = useState<{ rede: Rede; valor: string }[]>(
    atual?.ajustes?.length ? atual.ajustes.map((a) => ({ rede: a.rede, valor: String(a.valor) })) : [{ rede: ligadas[0] ?? "google", valor: "" }],
  );

  const [sugestao, setSugestao] = useState<string | null>(null);
  const [melhorando, setMelhorando] = useState(false);
  const melhorar = async () => {
    setMelhorando(true);
    try { setSugestao(await melhorarTexto(descricao)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível melhorar o texto."); }
    finally { setMelhorando(false); }
  };

  const salvar = async (d = descricao, a = acoes, aj = ajustes) => {
    const novo = {
      descricao: d,
      acoes: a.map((x) => x.trim()).filter(Boolean),
      ajustes: aj.filter((x) => x.valor.trim() !== "" && Number.isFinite(numeroDe(x.valor))).map((x) => ({ rede: x.rede, valor: numeroDe(x.valor) })),
    };
    // Há uma linha por cliente no banco: sair do campo sem mudar nada, olhando outro período, apagaria a semana salva.
    const salvo = { descricao: atual?.descricao ?? "", acoes: atual?.acoes ?? [], ajustes: (atual?.ajustes ?? []).map((x) => ({ rede: x.rede, valor: x.valor })) };
    if (JSON.stringify(novo) === JSON.stringify(salvo)) return;
    await onSalvar({ semana: semanaRef, ...novo, recomendacoes: atual?.recomendacoes ?? [], fechamento: atual?.fechamento ?? "" });
  };

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`sem-${id}`}>O que aconteceu na semana</Label>
          <Button type="button" size="sm" variant="outline" disabled={!descricao.trim() || melhorando} onClick={melhorar}>
            <Wand2 className="mr-1.5 h-4 w-4" />{melhorando ? "Melhorando..." : "Melhorar com IA"}
          </Button>
        </div>
        <div className="relative">
          <Textarea
            id={`sem-${id}`} rows={4} value={descricao} onChange={(e) => setDescricao(e.target.value)} onBlur={() => salvar()} className="pb-11"
            placeholder="Ex.: saldo reposto na terça, campanha voltou a rodar a semana inteira. Considerar 6 conversões no Google."
          />
          <Microfone className="absolute bottom-2 right-2" onTexto={(t) => { const novo = descricao.trim() ? `${descricao.trimEnd()}\n${t}` : t; setDescricao(novo); void salvar(novo); }} />
        </div>
        {sugestao !== null && (
          <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-2.5">
            <p className="text-xs font-medium text-muted-foreground">Sugestão da IA</p>
            <p className="whitespace-pre-wrap text-sm">{sugestao}</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" onClick={() => { setDescricao(sugestao); void salvar(sugestao); setSugestao(null); }}>Aprovar mudança</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setSugestao(null)}>Manter anterior</Button>
            </div>
          </div>
        )}
      </div>
      <div className={cn("grid gap-4", mostrarAjustes && "sm:grid-cols-2")}>
        <div className="space-y-1.5">
          <Label className="block">Ações urgentes (opcional)</Label>
          {acoes.map((a, i) => (
            <div key={i} className="flex gap-1.5">
              <Input value={a} placeholder="Ex.: repor saldo do Google" aria-label={`Ação urgente ${i + 1}`} onChange={(e) => setAcoes(acoes.map((x, j) => (j === i ? e.target.value : x)))} onBlur={() => salvar()} />
              {acoes.length > 1 && (
                <Button type="button" size="icon" variant="ghost" className="shrink-0" aria-label="Remover ação" onClick={() => { const n = acoes.filter((_, j) => j !== i); setAcoes(n); void salvar(descricao, n, ajustes); }}><X className="h-4 w-4" /></Button>
              )}
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => setAcoes([...acoes, ""])}><Plus className="mr-1 h-4 w-4" />Adicionar ação</Button>
        </div>
        {mostrarAjustes && (
          <div className="space-y-1.5">
            <Label className="block">Ajustar números</Label>
            {ajustes.map((a, i) => (
              <div key={i} className="flex gap-1.5">
                <select
                  className={cn(campo, "min-w-0 flex-1")} aria-label="Plataforma do ajuste" value={a.rede}
                  onChange={(e) => { const n = ajustes.map((x, j) => (j === i ? { ...x, rede: e.target.value as Rede } : x)); setAjustes(n); void salvar(descricao, acoes, n); }}
                >
                  {REDES.filter((r) => ligadas.includes(r) || r === a.rede).map((r) => <option key={r} value={r}>{rotuloAjuste(r)}</option>)}
                </select>
                <Input
                  className="w-20 shrink-0" inputMode="decimal" placeholder="6" aria-label="Valor corrigido" value={a.valor}
                  onChange={(e) => setAjustes(ajustes.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} onBlur={() => salvar()}
                />
                {ajustes.length > 1 && (
                  <Button type="button" size="icon" variant="ghost" className="shrink-0" aria-label="Remover ajuste" onClick={() => { const n = ajustes.filter((_, j) => j !== i); setAjustes(n); void salvar(descricao, acoes, n); }}><X className="h-4 w-4" /></Button>
                )}
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" onClick={() => setAjustes([...ajustes, { rede: ligadas.find((r) => !ajustes.some((x) => x.rede === r)) ?? ligadas[0] ?? "google", valor: "" }])}><Plus className="mr-1 h-4 w-4" />Ajustar outra plataforma</Button>
          </div>
        )}
      </div>
      {mostrarAjustes && ajustes.filter((a) => a.valor.trim() && Number.isFinite(numeroDe(a.valor))).map((a, i) => (
        <p key={i} className="flex items-center gap-1.5 text-xs text-muted-foreground"><Check className="h-3.5 w-3.5 text-emerald-500" />Ajuste aplicado: {rotuloAjuste(a.rede)} para {a.valor} (custo por resultado e resumo são recalculados)</p>
      ))}
    </div>
  );
}

/* Semana de cada cliente: preenche tudo de uma vez, sem abrir cliente por cliente. */
export function SemanaDialog({ aberto, onFechar, alvo, contas, semanas, semanaRef, agLabel, onSalvar }: {
  aberto: boolean; onFechar: () => void; alvo: ClienteRel[]; contas: ContaRel[]; semanas: Record<string, SemanaRel>; semanaRef: string;
  agLabel: (c: ClienteRel) => string; onSalvar: (clienteId: string, s: SemanaRel) => Promise<void>;
}) {
  const { meta } = useAgencias();
  const faltam = alvo.filter((c) => !descricaoValida(semanas[c.id], semanaRef)).length;
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="flex max-h-[92vh] max-w-4xl flex-col gap-3">
        <DialogHeader><DialogTitle>Semana de cada cliente</DialogTitle><DialogDescription>Preencha o que aconteceu, as ações urgentes e os números a corrigir. Tudo é salvo ao sair de cada campo.</DialogDescription></DialogHeader>
        <ul className="min-h-0 flex-1 space-y-3 overflow-auto pr-1">
          {alvo.map((c) => {
            const ligadas = REDES.filter((r) => contas.some((x) => x.cliente_id === c.id && x.plataforma === r));
            return (
              <li key={c.id} className="space-y-3 rounded-lg border p-3" style={{ borderLeft: `4px solid ${meta(c.agencia)?.hex ?? "transparent"}`, backgroundColor: `${meta(c.agencia)?.hex ?? "#000000"}0d` }}>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{c.nome}</span>
                  <Badge variant="outline" style={agenciaBadgeStyle(meta(c.agencia)?.hex)}>{agLabel(c)}</Badge>
                  <span className="ml-auto flex items-center gap-2">{ligadas.map((r) => <Logo key={r} rede={r} size={18} />)}</span>
                </div>
                <CamposSemana id={c.id} semana={semanas[c.id]} semanaRef={semanaRef} ligadas={ligadas} onSalvar={(s) => onSalvar(c.id, s)} />
              </li>
            );
          })}
          {alvo.length === 0 && <li className="p-3 text-sm text-muted-foreground">Nenhum cliente com conta ligada.</li>}
        </ul>
        <DialogFooter className="items-center gap-2 sm:justify-between">
          <p className={cn("text-xs", faltam ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>{faltam ? `Faltam ${faltam} de ${alvo.length} descrições` : `${alvo.length} de ${alvo.length} descrições preenchidas`}</p>
          <Button onClick={onFechar}>Concluir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
