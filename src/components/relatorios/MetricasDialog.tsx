import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Plus, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { METRICAS, NOME_REDE, REDES, type Rede } from "@/lib/relatoriosCalculo";
import { aplicarTemplate, excluirTemplate, salvarTemplate, type ClienteRel, type ContaRel, type TemplateRel, type UsoRel } from "@/lib/relatoriosApi";
import { cn } from "@/lib/utils";
import { Logo } from "./Logo";

interface Rascunho { id: string; nome: string; rede: Rede; metricas: string[] } // id "" = template novo, ainda fora do banco

/* Templates de métricas: criados por plataforma, aplicados a clientes em massa, salvos até trocar. */
export function MetricasDialog({ aberto, onFechar, templates, uso, contas, clientes, ocultos, agencias, agLabel, onMudou }: {
  aberto: boolean; onFechar: () => void; templates: TemplateRel[]; uso: UsoRel; contas: ContaRel[]; clientes: ClienteRel[];
  ocultos: { clientes: Set<string>; agencias: Set<string> }; agencias: string[]; agLabel: (c: ClienteRel) => string; onMudou: () => Promise<void> | void;
}) {
  const [rede, setRede] = useState<Rede>("meta");
  const [draft, setDraft] = useState<Rascunho | null>(null);
  const [aplicando, setAplicando] = useState(false);
  const [ag, setAg] = useState("Todas");
  const [q, setQ] = useState("");
  const [marc, setMarc] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState("");
  const [bm, setBm] = useState("");
  const lista = templates.filter((t) => t.plataforma === rede);
  const salvo = draft?.id ? templates.find((t) => t.id === draft.id) : undefined;
  const sujo = !!draft && (!salvo || salvo.nome !== draft.nome || salvo.metricas.join("|") !== draft.metricas.join("|"));
  const disponiveis = Object.keys(METRICAS[rede]);

  const trocaRede = (r: Rede) => { setRede(r); setDraft(null); setAplicando(false); setMsg(""); };
  const abrir = (t: TemplateRel) => { setDraft({ id: t.id, nome: t.nome, rede: t.plataforma, metricas: [...t.metricas] }); setAplicando(false); setMsg(""); };
  const alterna = (m: string) => draft && setDraft({ ...draft, metricas: draft.metricas.includes(m) ? draft.metricas.filter((x) => x !== m) : [...draft.metricas, m] });
  const mover = (i: number, d: number) => {
    if (!draft) return;
    const a = [...draft.metricas]; const j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]]; setDraft({ ...draft, metricas: a });
  };

  /** Grava o rascunho e devolve o id; `null` se faltou algo ou o banco recusou. */
  const salvar = async (): Promise<string | null> => {
    if (!draft) return null;
    if (!draft.nome.trim()) { setMsg("Dê um nome ao template."); return null; }
    if (!draft.metricas.length) { setMsg("Marque ao menos uma métrica."); return null; }
    try {
      const id = await salvarTemplate({ id: draft.id || undefined, plataforma: draft.rede, nome: draft.nome, metricas: draft.metricas });
      setDraft({ ...draft, id });
      setMsg("Template salvo.");
      await onMudou();
      return id;
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setMsg(/duplicate|unique|23505/i.test(m) ? "Já existe um template com esse nome nesta plataforma." : m || "Não foi possível salvar.");
      return null;
    }
  };
  const excluir = async () => {
    if (!draft?.id) return;
    try { await excluirTemplate(draft.id); setDraft(null); setMsg("Template excluído."); await onMudou(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Não foi possível excluir."); }
  };

  // clientes visíveis (ocultos fora) que têm conta dessa plataforma ligada
  const candidatos = clientes.filter((c) => !ocultos.clientes.has(c.id) && !ocultos.agencias.has(agLabel(c)) && contas.some((x) => x.cliente_id === c.id && x.plataforma === rede));
  const vistos = candidatos.filter((c) => (ag === "Todas" || agLabel(c) === ag) && c.nome.toLowerCase().includes(q.toLowerCase()));
  const todos = vistos.length > 0 && vistos.every((c) => marc.has(c.id));
  const iniciarAplicar = async () => {
    const id = await salvar();
    if (!id) return;
    setMarc(new Set(candidatos.filter((c) => uso[c.id]?.[rede] === id).map((c) => c.id)));
    setAg("Todas"); setQ(""); setAplicando(true);
  };
  const confirmar = async () => {
    if (!draft?.id) return;
    try {
      await aplicarTemplate(draft.id, rede, vistos.filter((c) => marc.has(c.id)).map((c) => c.id), vistos.filter((c) => !marc.has(c.id)).map((c) => c.id));
      setMsg(`Template aplicado a ${vistos.filter((c) => marc.has(c.id)).length} cliente(s).`); setAplicando(false);
      await onMudou();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Não foi possível aplicar."); }
  };
  const alt = (id: string) => setMarc((m) => { const n = new Set(m); if (!n.delete(id)) n.add(id); return n; });
  const nomeTpl = (id?: string) => templates.find((t) => t.id === id)?.nome;
  const usam = (id: string) => Object.values(uso).filter((m) => m[rede] === id).length;

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-auto">
        <DialogHeader><DialogTitle>Métricas do relatório</DialogTitle><DialogDescription>Monte um template por plataforma, na ordem do relatório, e aplique a vários clientes. Fica salvo até você trocar. As métricas valem para cada campanha, e o relatório traz um bloco por campanha, sem misturar.</DialogDescription></DialogHeader>
        <div className="flex flex-wrap gap-1">
          {REDES.map((r) => (
            <button key={r} type="button" onClick={() => trocaRede(r)} className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm", rede === r ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted")}><Logo rede={r} size={16} />{NOME_REDE[r]}</button>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-[13rem_1fr]">
          <div className="space-y-2">
            <Button size="sm" variant="outline" className="w-full" onClick={() => { setDraft({ id: "", nome: "", rede, metricas: [] }); setAplicando(false); setMsg(""); }}><Plus className="mr-1.5 h-4 w-4" />Novo template</Button>
            <ul className="space-y-1">
              {lista.map((t) => (
                <li key={t.id}><button type="button" onClick={() => abrir(t)} className={cn("w-full rounded-md border px-2.5 py-1.5 text-left text-sm", draft?.id === t.id ? "border-primary bg-primary/10" : "hover:bg-muted")}><span className="block truncate font-medium">{t.nome}</span><span className="text-xs text-muted-foreground">{t.metricas.length} métricas · {usam(t.id)} cliente(s)</span></button></li>
              ))}
              {lista.length === 0 && <li className="text-sm text-muted-foreground">Nenhum template nesta plataforma.</li>}
            </ul>
          </div>
          <div className="min-w-0">
            {!draft ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Escolha um template ou crie um novo.</p>
            ) : aplicando ? (
              <div className="space-y-3">
                <p className="text-sm font-medium">Aplicar “{draft.nome}” a quais clientes?</p>
                <div className="flex flex-wrap items-center gap-2">
                  <select className="h-9 rounded-md border border-input bg-background px-2.5 text-sm" value={ag} onChange={(e) => setAg(e.target.value)} aria-label="Agência"><option>Todas</option>{agencias.map((a) => <option key={a}>{a}</option>)}</select>
                  <div className="relative min-w-36 flex-1"><Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar cliente" value={q} onChange={(e) => setQ(e.target.value)} /></div>
                </div>
                <div className="flex items-center gap-2"><Checkbox checked={todos} onCheckedChange={(c) => setMarc((m) => { const n = new Set(m); vistos.forEach((x) => (c ? n.add(x.id) : n.delete(x.id))); return n; })} aria-label="Selecionar todos" /><span className="text-sm text-muted-foreground">{vistos.filter((c) => marc.has(c.id)).length} selecionado(s) de {vistos.length}</span></div>
                <ul className="max-h-64 divide-y overflow-auto rounded-lg border">
                  {vistos.map((c) => (
                    <li key={c.id}><label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50"><Checkbox checked={marc.has(c.id)} onCheckedChange={() => alt(c.id)} /><span className="flex-1 truncate text-sm">{c.nome}</span><span className="text-xs text-muted-foreground">{agLabel(c)}</span><span className="w-28 truncate text-right text-xs text-muted-foreground">{nomeTpl(uso[c.id]?.[rede]) ?? "sem template"}</span></label></li>
                  ))}
                  {vistos.length === 0 && <li className="p-3 text-sm text-muted-foreground">Nenhum cliente com conta desta plataforma ligada.</li>}
                </ul>
                {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
                <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setAplicando(false)}>Voltar</Button><Button onClick={confirmar}><Check className="mr-1.5 h-4 w-4" />Aplicar</Button></div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1"><Label htmlFor="tpl-nome">Nome do template</Label><Input id="tpl-nome" value={draft.nome} placeholder="Ex.: Leads padrão" onChange={(e) => setDraft({ ...draft, nome: e.target.value })} /></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-xs font-medium text-muted-foreground">Ordem no relatório ({draft.metricas.length})</p>
                    <ol className="max-h-64 space-y-1 overflow-auto rounded-lg border p-1.5">
                      {draft.metricas.map((m, i) => (
                        <li key={m} className="flex items-center gap-1 rounded bg-muted/40 px-2 py-1 text-sm"><span className="w-5 text-xs text-muted-foreground">{i + 1}</span><span className="flex-1 truncate">{m}</span>
                          <button type="button" aria-label={`Subir ${m}`} disabled={i === 0} onClick={() => mover(i, -1)} className="rounded p-0.5 hover:bg-muted disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                          <button type="button" aria-label={`Descer ${m}`} disabled={i === draft.metricas.length - 1} onClick={() => mover(i, 1)} className="rounded p-0.5 hover:bg-muted disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                          <button type="button" aria-label={`Remover ${m}`} onClick={() => alterna(m)} className="rounded p-0.5 hover:bg-muted"><X className="h-3.5 w-3.5" /></button></li>
                      ))}
                      {draft.metricas.length === 0 && <li className="p-2 text-sm text-muted-foreground">Marque métricas ao lado.</li>}
                    </ol>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-medium text-muted-foreground">Métricas disponíveis</p>
                    <div className="relative mb-1.5"><Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar métrica" aria-label="Buscar métrica" value={bm} onChange={(e) => setBm(e.target.value)} /></div>
                    <ul className="max-h-56 overflow-auto rounded-lg border p-1.5">
                      {disponiveis.filter((m) => m.toLowerCase().includes(bm.trim().toLowerCase())).map((m) => (
                        <li key={m}><label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted/50"><Checkbox checked={draft.metricas.includes(m)} onCheckedChange={() => alterna(m)} />{m}</label></li>
                      ))}
                    </ul>
                  </div>
                </div>
                {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
                <div className="flex flex-wrap items-center gap-2">
                  {salvo && <Button variant="ghost" size="sm" className="text-destructive" onClick={excluir}><Trash2 className="mr-1.5 h-4 w-4" />Excluir</Button>}
                  <div className="ml-auto flex gap-2"><Button variant="outline" onClick={() => void salvar()} disabled={!sujo}>Salvar template</Button><Button onClick={iniciarAplicar}>Aplicar a clientes</Button></div>
                </div>
              </div>
            )}
          </div>
        </div>
        <DialogFooter><Button onClick={onFechar}>Concluir</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
