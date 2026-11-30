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
import { gerarSemanaIA, iaDaSemana, type ClienteRel, type ContaRel, type SemanaRel, type SugestaoSemana } from "@/lib/relatoriosApi";
import { agenciaBadgeStyle, useAgencias } from "@/lib/agencias";
import { cn } from "@/lib/utils";
import { Logo } from "./Logo";
import { Microfone } from "./Microfone";
import { SugestaoIA } from "./SugestaoIA";

const campo = "h-9 rounded-md border border-input bg-background px-2.5 text-sm";
const rotuloAjuste = (r: Rede) => `${r === "google" ? "Conversões" : "Resultado"} (${NOME_REDE[r].replace(" Ads", "")})`;
const numeroDe = (s: string) => Number(s.trim().replace(",", "."));

/** Descrição da semana vale só se foi escrita para a semana do relatório atual. */
export const descricaoValida = (s: SemanaRel | undefined, semanaRef: string) => !!s && s.semana === semanaRef && (!!s.sem_descricao || s.descricao.trim() !== "");

/** Pede à IA (iaDaSemana) e devolve a sugestão com a marca dos números usados. */
export type MelhorarSemana = (descricao: string, acoes: string[], soRec: boolean) => Promise<SugestaoSemana>;

/**
 * Campos da semana de UM cliente (texto, ações urgentes, ajuste de números). Salva ao sair do campo.
 * Botão único de IA: "Melhorar com IA" sugere texto, recomendações e frase final; com recomendação salva ou sugestão
 * na tela vira "Refazer recomendações com IA" (só as recomendações). A sugestão sempre passa pelo "Aprovar".
 * Estado local começa do que está salvo; para recarregar de fora, remonte o componente (`key`).
 */
export function CamposSemana({ id, semana, semanaRef, ligadas, onSalvar, melhorar, mostrarAjustes = true, sugestaoExterna, onLimparExterna, onMudarExterna }: {
  id: string; semana: SemanaRel | undefined; semanaRef: string; ligadas: Rede[]; onSalvar: (s: SemanaRel) => Promise<void>; melhorar: MelhorarSemana; mostrarAjustes?: boolean;
  /** Sugestão gerada pelo "Melhorar tudo com IA"; aprovar/manter chama onLimparExterna. */
  sugestaoExterna?: SugestaoSemana; onLimparExterna?: () => void; onMudarExterna?: (s: SugestaoSemana) => void;
}) {
  const atual = semana && semana.semana === semanaRef ? semana : undefined;
  const [descricao, setDescricao] = useState(atual?.descricao ?? "");
  const [semDesc, setSemDesc] = useState(!!atual?.sem_descricao);
  const [parcial, setParcial] = useState("");
  const [acoes, setAcoes] = useState<string[]>(atual?.acoes?.length ? atual.acoes : [""]);
  const [ajustes, setAjustes] = useState<{ rede: Rede; valor: string }[]>(
    atual?.ajustes?.length ? atual.ajustes.map((a) => ({ rede: a.rede, valor: String(a.valor) })) : [{ rede: ligadas[0] ?? "google", valor: "" }],
  );
  // Quase nunca usados: ficam recolhidos em links até ter algo salvo ou o André clicar.
  const [verAcoes, setVerAcoes] = useState(!!atual?.acoes?.length);
  const [verAjustes, setVerAjustes] = useState(!!atual?.ajustes?.length);
  const ajustesAbertos = mostrarAjustes && verAjustes;
  const link = "text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline";

  const [sugestaoLocal, setSugestao] = useState<SugestaoSemana | null>(null);
  const sugestao = sugestaoLocal ?? sugestaoExterna ?? null;
  const mudarSugestao = (s: SugestaoSemana) => (sugestaoLocal ? setSugestao(s) : onMudarExterna?.(s));
  const fecharSugestao = () => { setSugestao(null); onLimparExterna?.(); };
  const [melhorando, setMelhorando] = useState(false);
  const refazer = !!atual?.recomendacoes?.length || sugestao !== null || semDesc;
  const usarIA = async () => {
    setMelhorando(true);
    try {
      // Refazer: o texto (salvo ou o sugerido) fica, só as recomendações e a frase final mudam.
      const texto = semDesc ? "" : sugestao?.texto ?? descricao;
      const r = await melhorar(texto, acoes.map((x) => x.trim()).filter(Boolean), refazer);
      setSugestao(refazer && sugestao?.texto !== undefined ? { ...r, texto: sugestao.texto } : r);
    } catch (e) { toast.error(e instanceof Error ? e.message : "A IA não conseguiu agora. Tente de novo."); }
    finally { setMelhorando(false); }
  };

  const salvar = async (d = descricao, a = acoes, aj = ajustes, rec?: { proximos: string[]; fechamento: string; marca?: string | null }, sd = semDesc) => {
    const novo = {
      descricao: d,
      sem_descricao: sd,
      acoes: a.map((x) => x.trim()).filter(Boolean),
      ajustes: aj.filter((x) => x.valor.trim() !== "" && Number.isFinite(numeroDe(x.valor))).map((x) => ({ rede: x.rede, valor: numeroDe(x.valor) })),
    };
    // Há uma linha por cliente no banco: sair do campo sem mudar nada, olhando outro período, apagaria a semana salva.
    const salvo = { descricao: atual?.descricao ?? "", sem_descricao: !!atual?.sem_descricao, acoes: atual?.acoes ?? [], ajustes: (atual?.ajustes ?? []).map((x) => ({ rede: x.rede, valor: x.valor })) };
    if (!rec && JSON.stringify(novo) === JSON.stringify(salvo)) return;
    await onSalvar({ semana: semanaRef, ...novo, recomendacoes: rec ? rec.proximos : atual?.recomendacoes ?? [], fechamento: rec ? rec.fechamento : atual?.fechamento ?? "", marca: rec ? rec.marca ?? null : atual?.marca ?? null });
  };

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`sem-${id}`}>O que aconteceu na semana</Label>
          <Button type="button" size="sm" variant="outline" disabled={melhorando} onClick={usarIA}>
            <Wand2 className="mr-1.5 h-4 w-4" />{melhorando ? "Pensando..." : refazer ? "Refazer recomendações com IA" : "Melhorar com IA"}
          </Button>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={semDesc} onChange={(e) => { setSemDesc(e.target.checked); void salvar(descricao, acoes, ajustes, undefined, e.target.checked); }} />
          Enviar sem o descritivo (só os dados e os próximos passos)
        </label>
        <div className="relative">
          <Textarea
            id={`sem-${id}`} rows={4} disabled={semDesc} value={descricao} onChange={(e) => setDescricao(e.target.value)} onBlur={() => salvar()} className="pb-11"
            placeholder="Ex.: saldo reposto na terça, campanha voltou a rodar a semana inteira. Considerar 6 conversões no Google."
          />
          {parcial && <p className="absolute inset-x-3 bottom-2 right-12 max-h-10 overflow-hidden rounded bg-background/90 text-sm font-bold text-foreground/50" aria-live="polite">{parcial.length > 120 ? `…${parcial.slice(-120)}` : parcial}</p>}
          {!semDesc && <Microfone className="absolute bottom-2 right-2" onParcial={setParcial} onTexto={(t) => { const novo = descricao.trim() ? `${descricao.trimEnd()}\n${t}` : t; setDescricao(novo); void salvar(novo); }} />}
        </div>
        {sugestao !== null && (
          <SugestaoIA
            titulo="Sugestão da IA" valor={sugestao} onMudar={mudarSugestao} rotuloDescartar="Manter anterior" onDescartar={fecharSugestao}
            onAprovar={(v) => {
              const d = v.texto ?? descricao;
              setDescricao(d);
              void salvar(d, acoes, ajustes, v.proximos ? { proximos: v.proximos, fechamento: v.fechamento ?? "", marca: sugestao.marca } : undefined);
              fecharSugestao();
            }}
          />
        )}
      </div>
      {(verAcoes || ajustesAbertos) && (
      <div className={cn("grid gap-4", verAcoes && ajustesAbertos && "sm:grid-cols-2")}>
        {verAcoes && (
        <div className="space-y-1.5">
          <Label className="block">Ações urgentes (opcional)</Label>
          {acoes.map((a, i) => (
            <div key={i} className="flex gap-1.5">
              <Input value={a} autoFocus={i === 0 && !atual?.acoes?.length} placeholder="Ex.: repor saldo do Google" aria-label={`Ação urgente ${i + 1}`} onChange={(e) => setAcoes(acoes.map((x, j) => (j === i ? e.target.value : x)))} onBlur={() => salvar()} />
              {acoes.length > 1 && (
                <Button type="button" size="icon" variant="ghost" className="shrink-0" aria-label="Remover ação" onClick={() => { const n = acoes.filter((_, j) => j !== i); setAcoes(n); void salvar(descricao, n, ajustes); }}><X className="h-4 w-4" /></Button>
              )}
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => setAcoes([...acoes, ""])}><Plus className="mr-1 h-4 w-4" />Adicionar ação</Button>
        </div>
        )}
        {ajustesAbertos && (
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
                  className="w-20 shrink-0" inputMode="decimal" placeholder="6" aria-label="Valor corrigido" value={a.valor} autoFocus={i === 0 && !atual?.ajustes?.length}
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
      )}
      {(!verAcoes || (mostrarAjustes && !verAjustes)) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {!verAcoes && <button type="button" className={link} onClick={() => setVerAcoes(true)}>+ ação urgente</button>}
          {mostrarAjustes && !verAjustes && <button type="button" className={link} onClick={() => setVerAjustes(true)}>+ ajustar número</button>}
        </div>
      )}
      {mostrarAjustes && ajustes.filter((a) => a.valor.trim() && Number.isFinite(numeroDe(a.valor))).map((a, i) => (
        <p key={i} className="flex items-center gap-1.5 text-xs text-muted-foreground"><Check className="h-3.5 w-3.5 text-emerald-500" />Ajuste aplicado: {rotuloAjuste(a.rede)} para {a.valor} (custo por resultado e resumo são recalculados)</p>
      ))}
    </div>
  );
}

/* Semana de cada cliente: preenche tudo de uma vez, sem abrir cliente por cliente. */
export function SemanaDialog({ aberto, onFechar, alvo, contas, semanas, semanaRef, agLabel, agencias, contextoDe, onSalvar }: {
  aberto: boolean; onFechar: () => void; alvo: ClienteRel[]; contas: ContaRel[]; semanas: Record<string, SemanaRel>; semanaRef: string;
  agLabel: (c: ClienteRel) => string; agencias: string[]; contextoDe: (c: ClienteRel) => Promise<{ texto: string; marca: string }>; onSalvar: (clienteId: string, s: SemanaRel) => Promise<void>;
}) {
  const { meta } = useAgencias();
  const [ag, setAg] = useState("Todas");
  const [sugs, setSugs] = useState<Record<string, SugestaoSemana>>({});
  const [progresso, setProgresso] = useState<{ feitos: number; total: number } | null>(null);
  const [versao, setVersao] = useState(0);
  const lista = alvo.filter((c) => ag === "Todas" || agLabel(c) === ag);
  const faltam = lista.filter((c) => !descricaoValida(semanas[c.id], semanaRef)).length;
  // "Melhorar tudo" reescreve o texto: fica de fora quem foi marcado para enviar sem descritivo.
  const preenchidos = lista.filter((c) => descricaoValida(semanas[c.id], semanaRef) && !semanas[c.id].sem_descricao);
  const nSugs = lista.filter((c) => sugs[c.id] !== undefined).length;
  const limpar = (id: string) => setSugs((m) => { const n = { ...m }; delete n[id]; return n; });
  const melhorarDe = (c: ClienteRel): MelhorarSemana => async (d, a, soRec) => {
    const ctx = await contextoDe(c);
    return { ...(await iaDaSemana(d, ctx.texto, a, soRec)), marca: ctx.marca };
  };

  // Só os clientes do filtro que já têm "o que aconteceu". Três pedidos por vez.
  const melhorarTudo = async () => {
    const fila = [...preenchidos];
    const total = fila.length;
    setProgresso({ feitos: 0, total });
    let feitos = 0;
    const erros: string[] = [];
    const worker = async () => {
      for (let c = fila.shift(); c; c = fila.shift()) {
        try {
          const ctx = await contextoDe(c);
          const novo = await gerarSemanaIA(semanas[c.id].descricao, ctx.texto, semanas[c.id].acoes);
          setSugs((m) => ({ ...m, [c.id]: { ...novo, marca: ctx.marca } }));
        } catch (e) { erros.push(`${c.nome}: ${e instanceof Error ? e.message : "falhou"}`); }
        setProgresso({ feitos: ++feitos, total });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setProgresso(null);
    if (erros.length) toast.error(`${erros.length} sem sugestão: ${erros.join(" | ")}`, { duration: 15000 });
    else toast.success("Sugestões prontas. Revise e aprove.");
  };
  const aprovarTodas = () => {
    for (const c of lista) {
      const novo = sugs[c.id];
      if (novo !== undefined) void onSalvar(c.id, { ...semanas[c.id], semana: semanaRef, descricao: novo.texto?.trim() || semanas[c.id].descricao, recomendacoes: novo.proximos?.map((p) => p.trim()).filter(Boolean) ?? semanas[c.id].recomendacoes, fechamento: novo.fechamento?.trim() ?? semanas[c.id].fechamento, marca: novo.proximos ? novo.marca ?? null : semanas[c.id].marca });
    }
    setSugs((m) => { const n = { ...m }; for (const c of lista) delete n[c.id]; return n; });
    setVersao((v) => v + 1); // CamposSemana guarda o texto em estado local: remonta para mostrar o aprovado
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="flex max-h-[92vh] max-w-4xl flex-col gap-3">
        <DialogHeader><DialogTitle>Semana de cada cliente</DialogTitle><DialogDescription>Preencha o que aconteceu, as ações urgentes e os números a corrigir. Tudo é salvo ao sair de cada campo.</DialogDescription></DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1">
            {["Todas", ...agencias].map((a) => (
              <button key={a} type="button" onClick={() => setAg(a)} className={cn("rounded-full border px-3 py-1 text-sm", ag === a ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{a}</button>
            ))}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {nSugs > 0 && <Button size="sm" variant="outline" onClick={aprovarTodas}><Check className="mr-1.5 h-4 w-4" />Aprovar {nSugs} {nSugs === 1 ? "sugestão" : "sugestões"}</Button>}
            <Button size="sm" disabled={!preenchidos.length || !!progresso} onClick={melhorarTudo}>
              <Wand2 className="mr-1.5 h-4 w-4" />{progresso ? `Melhorando ${progresso.feitos}/${progresso.total}...` : `Melhorar tudo com IA (${preenchidos.length})`}
            </Button>
          </div>
        </div>
        <ul className="min-h-0 flex-1 space-y-3 overflow-auto pr-1">
          {lista.map((c) => {
            const ligadas = REDES.filter((r) => contas.some((x) => x.cliente_id === c.id && x.plataforma === r));
            return (
              <li key={`${c.id}-${versao}`} className="space-y-3 rounded-lg border p-3" style={{ borderLeft: `4px solid ${meta(c.agencia)?.hex ?? "transparent"}`, backgroundColor: `${meta(c.agencia)?.hex ?? "#000000"}0d` }}>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{c.nome}</span>
                  <Badge variant="outline" style={agenciaBadgeStyle(meta(c.agencia)?.hex)}>{agLabel(c)}</Badge>
                  <span className="ml-auto flex items-center gap-2">{ligadas.map((r) => <Logo key={r} rede={r} size={18} />)}</span>
                </div>
                <CamposSemana id={c.id} semana={semanas[c.id]} semanaRef={semanaRef} ligadas={ligadas} onSalvar={(s) => onSalvar(c.id, s)} melhorar={melhorarDe(c)} sugestaoExterna={sugs[c.id]} onLimparExterna={() => limpar(c.id)} onMudarExterna={(v) => setSugs((m) => ({ ...m, [c.id]: v }))} />
              </li>
            );
          })}
          {lista.length === 0 && <li className="p-3 text-sm text-muted-foreground">Nenhum cliente com conta ligada{ag !== "Todas" ? ` em ${ag}` : ""}.</li>}
        </ul>
        <DialogFooter className="items-center gap-2 sm:justify-between">
          <p className={cn("text-xs", faltam ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>{faltam ? `Faltam ${faltam} de ${lista.length} descrições` : `${lista.length} de ${lista.length} descrições preenchidas`}</p>
          <Button onClick={onFechar}>Concluir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
