import { useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, Copy, ListChecks, Settings, Upload, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { METRICAS, NOME_REDE, REDES, calcular, formatar, textoVariacao, variacao, type Linha, type Rede } from "@/lib/relatoriosCalculo";
import { SugestaoIA } from "./SugestaoIA";
import { linhasDaConta, recomendarProximos, type ClienteRel, type ContaRel, type GeradoRel, type SemanaRel, type TemplateRel, type UsoRel } from "@/lib/relatoriosApi";
import { gerarRelatorio, marcaNumeros } from "@/lib/relatoriosFormato";
import { montarEntrada, type ArgsMontar } from "@/lib/relatoriosMontar";
import { dd } from "@/lib/relatoriosPeriodo";
import { cn } from "@/lib/utils";
import { Logo } from "./Logo";
import { CamposSemana } from "./SemanaDialog";
import { useEstadoF5 } from "@/lib/estadoF5";

export type LinhasPorConta = Record<string, (Linha & { campanha: string })[]>;
export interface PeriodoRel { ini: string; fim: string; compIni: string; compFim: string }

/** Liga cliente, contas, template, linhas e texto da semana nos argumentos do `montarEntrada`. */
export function argsDoCliente(a: {
  cliente: ClienteRel; contas: ContaRel[]; templates: TemplateRel[]; uso: UsoRel; linhas: LinhasPorConta;
  periodo: PeriodoRel; semana: SemanaRel | undefined; semanaRef: string;
}): ArgsMontar {
  const s = a.semana && a.semana.semana === a.semanaRef ? a.semana : undefined;
  return {
    cliente: { nome: a.cliente.nome },
    ...a.periodo,
    plataformas: REDES.flatMap((rede) => {
      const conta = a.contas.find((c) => c.cliente_id === a.cliente.id && c.plataforma === rede);
      if (!conta) return [];
      const tpl = a.templates.find((t) => t.id === a.uso[a.cliente.id]?.[rede]);
      return [{ rede, metricas: tpl?.metricas ?? null, linhas: a.linhas[conta.id] ?? [] }];
    }),
    semana: { descricao: s?.descricao ?? "", acoes: s?.acoes ?? [], ajustes: s?.ajustes ?? [], recomendacoes: s?.recomendacoes, fechamento: s?.fechamento },
  };
}

/** Busca as linhas de cada conta que cobrem o período e o comparativo. */
export async function buscarLinhas(contas: ContaRel[], p: PeriodoRel): Promise<LinhasPorConta> {
  const desde = p.ini < p.compIni ? p.ini : p.compIni;
  const ate = p.fim > p.compFim ? p.fim : p.compFim;
  const pares = await Promise.all(contas.map(async (c) => [c.id, await linhasDaConta(c.id, desde, ate)] as const));
  return Object.fromEntries(pares);
}

/** Dia e hora locais (o banco guarda UTC: cortar o texto erraria o dia depois das 21 h). */
export const quando = (iso: string | null) => (iso ? `${dd(new Date(iso).toLocaleDateString("sv-SE"))} às ${new Date(iso).getHours()} h` : "");

export function DetalheCliente({ cliente, agencia, contas, templates, uso, semana, semanaRef, periodo, gerado, versaoDados, versaoSemana, onConfig, onImportar, onSalvarSemana, onSalvarTexto }: {
  cliente: ClienteRel; agencia: string; contas: ContaRel[]; templates: TemplateRel[]; uso: UsoRel; semana: SemanaRel | undefined; semanaRef: string;
  periodo: PeriodoRel; gerado: GeradoRel | undefined; versaoDados: number; versaoSemana: number; onConfig: () => void; onImportar: (rede: "meta" | "tiktok") => void;
  onSalvarSemana: (s: SemanaRel) => Promise<void>; onSalvarTexto: (texto: string, plataformas: Rede[]) => Promise<void>;
}) {
  const minhas = useMemo(() => REDES.flatMap((r) => contas.filter((c) => c.cliente_id === cliente.id && c.plataforma === r)), [contas, cliente.id]);
  const ligadas = minhas.map((c) => c.plataforma);
  const [linhas, setLinhas] = useState<LinhasPorConta>({});
  const [carregando, setCarregando] = useState(false);
  const [aba, setAba] = useEstadoF5<"previa" | "metricas">("detalhe.aba", "previa");
  const [copiado, setCopiado] = useState(false);
  const { ini, fim, compIni, compFim } = periodo;

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    buscarLinhas(minhas, { ini, fim, compIni, compFim })
      .then((l) => vivo && setLinhas(l))
      .catch((e) => vivo && toast.error(e instanceof Error ? e.message : "Não foi possível ler os números."))
      .finally(() => vivo && setCarregando(false));
    return () => { vivo = false; };
  }, [minhas, ini, fim, compIni, compFim, versaoDados]);

  const entrada = useMemo(
    () => montarEntrada(argsDoCliente({ cliente, contas, templates, uso, linhas, periodo: { ini, fim, compIni, compFim }, semana, semanaRef })),
    [cliente, contas, templates, uso, linhas, ini, fim, compIni, compFim, semana, semanaRef],
  );
  const previa = "erro" in entrada ? null : gerarRelatorio(entrada);
  const doGerado = gerado && gerado.ini === ini && gerado.fim === fim ? gerado.texto : null;
  const texto = doGerado ?? previa;

  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setEditando(false); }, [cliente.id, ini, fim]);
  const abrirEdicao = () => { if (!texto) return; setRascunho(texto); setEditando(true); };
  const salvarEdicao = async () => {
    if ("erro" in entrada) return;
    setSalvando(true);
    try { await onSalvarTexto(rascunho.trim(), entrada.plataformas.map((p) => p.rede)); setEditando(false); toast.success("Relatório editado."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar a edição."); }
    finally { setSalvando(false); }
  };

  // Recomendações e frase final por IA: cruzam o relatório (sem o fecho), o texto da semana e as ações pedidas.
  // `marca`: números em que a IA se baseou (marcaNumeros na hora da geração); editar a sugestão não troca a marca.
  const [sugRec, setSugRec] = useState<{ proximos: string[]; fechamento: string; marca?: string | null } | null>(null);
  const [pensando, setPensando] = useState(false);
  useEffect(() => { setSugRec(null); }, [cliente.id, ini, fim]);
  const semanaAtual: SemanaRel = semana && semana.semana === semanaRef ? semana : { semana: semanaRef, descricao: "", acoes: [], ajustes: [] };
  const temRec = !!semanaAtual.recomendacoes?.length;
  // Recomendações feitas com outros números (sync depois, ajuste, template ou período): não deixam copiar.
  const recVelha = temRec && !carregando && !("erro" in entrada) && semanaAtual.marca !== marcaNumeros(entrada);
  const gerarRec = async () => {
    if ("erro" in entrada) return;
    setPensando(true);
    try {
      const base = gerarRelatorio({ ...entrada, acoes: [], recomendacoes: undefined, fechamento: undefined });
      const marca = marcaNumeros(entrada);
      setSugRec({ ...(await recomendarProximos(base, semanaAtual.descricao, semanaAtual.acoes)), marca });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar as recomendações."); }
    finally { setPensando(false); }
  };
  const guardarRec = async (r: { proximos: string[]; fechamento: string; marca?: string | null } | null) => {
    try {
      await onSalvarSemana({ ...semanaAtual, recomendacoes: r?.proximos ?? [], fechamento: r?.fechamento ?? "", marca: r?.marca ?? null });
      setSugRec(null);
      toast.success(r ? "Recomendações salvas." : "Recomendações removidas.", { description: doGerado ? "Gere o relatório de novo para elas entrarem no texto já gerado." : undefined });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
  };

  const copiar = async () => {
    if (!texto || recVelha) return;
    try { await navigator.clipboard.writeText(texto); }
    catch { const a = document.createElement("textarea"); a.value = texto; document.body.appendChild(a); a.select(); document.execCommand("copy"); a.remove(); }
    setCopiado(true); setTimeout(() => setCopiado(false), 2000);
  };

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">{cliente.nome}</h2>
        <Badge variant="secondary">{agencia}</Badge>
        <Button size="sm" variant="outline" className="ml-auto" onClick={onConfig}><Settings className="mr-1.5 h-4 w-4" />Configurações</Button>
      </div>

      {minhas.length ? (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {minhas.map((c) => (
            <div key={c.id} className="rounded-lg border p-3">
              <div className="flex items-center gap-2 text-sm font-medium"><Logo rede={c.plataforma} size={20} />{NOME_REDE[c.plataforma]}</div>
              <p className="mt-1.5 truncate text-sm">{c.conta_nome}</p>
              <p className="truncate text-xs text-muted-foreground">{c.conta_id}{c.grupo ? ` · ${c.grupo}` : ""}</p>
              <p className="mt-1.5 flex items-center gap-1 truncate text-xs text-muted-foreground"><ListChecks className="h-3.5 w-3.5 shrink-0" />Métricas: {templates.find((t) => t.id === uso[cliente.id]?.[c.plataforma])?.nome ?? "nenhum template"}</p>
              <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                {c.plataforma === "google"
                  ? <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />Automático (script){c.ultimo_envio ? ` · último envio ${quando(c.ultimo_envio)}` : " · sem envio ainda"}</>
                  : <><Upload className="h-3.5 w-3.5" />CSV · <button type="button" className="underline" onClick={() => onImportar(c.plataforma as "meta" | "tiktok")}>importar</button></>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Nenhuma conta ligada a este cliente. Ligue em Configurações.</p>
      )}

      {minhas.length > 0 && (
        <div className="rounded-lg border p-3">
          <CamposSemana key={`${cliente.id}|${semanaRef}|${versaoSemana}`} id={`det-${cliente.id}`} semana={semana} semanaRef={semanaRef} ligadas={ligadas as Rede[]} onSalvar={onSalvarSemana} />
        </div>
      )}

      <div className="rounded-lg border">
        <div className="flex flex-wrap items-center gap-2 border-b p-2">
          {(["previa", "metricas"] as const).map((a) => (
            <button key={a} type="button" onClick={() => setAba(a)} className={cn("rounded-md px-3 py-1 text-sm", aba === a ? "bg-primary/10 font-medium" : "text-muted-foreground hover:bg-muted")}>{a === "previa" ? "Prévia do relatório" : "Métricas do período"}</button>
          ))}
          {doGerado && <span className="text-xs text-muted-foreground">Mostrando o relatório gerado</span>}
          {minhas.length > 0 && !carregando && !("erro" in entrada) && (
            <Button size="sm" variant="outline" className="ml-auto" disabled={pensando} onClick={gerarRec}>
              <Wand2 className="mr-1.5 h-4 w-4" />{pensando ? "Pensando..." : temRec ? "Refazer recomendações com IA" : "Recomendações com IA"}
            </Button>
          )}
          <Button size="sm" variant="outline" className={cn(!(minhas.length > 0 && !carregando && !("erro" in entrada)) && "ml-auto")} disabled={!texto || carregando || recVelha} title={recVelha ? "Refaça as recomendações: os números mudaram" : undefined} onClick={copiar}>{copiado ? <><Check className="mr-1.5 h-4 w-4 text-emerald-500" />Copiado</> : <><Copy className="mr-1.5 h-4 w-4" />Copiar para WhatsApp</>}</Button>
        </div>
        {sugRec && (
          <div className="m-3">
            <SugestaoIA
              titulo="Sugestão da IA: Recomendações e Próximos Passos" valor={sugRec} onMudar={(v) => setSugRec({ proximos: v.proximos ?? [], fechamento: v.fechamento ?? "", marca: sugRec.marca })}
              onAprovar={(v) => guardarRec({ proximos: v.proximos ?? [], fechamento: v.fechamento ?? "", marca: sugRec.marca })} onDescartar={() => setSugRec(null)} ocupado={pensando} onOutra={gerarRec}
            />
          </div>
        )}
        {recVelha && !sugRec && (
          <div role="alert" className="m-3 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
            <p className="font-medium text-amber-700 dark:text-amber-300">Recomendações feitas com outros números</p>
            <p className="mt-1 text-muted-foreground">Os números mudaram depois que a IA escreveu as recomendações (sincronização, ajuste, métricas ou período). O "Copiar para WhatsApp" fica bloqueado até você refazer.</p>
            <Button size="sm" className="mt-2" disabled={pensando} onClick={gerarRec}><Wand2 className="mr-1.5 h-4 w-4" />{pensando ? "Pensando..." : "Refazer recomendações com IA"}</Button>
          </div>
        )}
        {temRec && !sugRec && !recVelha && (
          <p className="px-3 pt-2 text-xs text-muted-foreground">Recomendações da IA em uso no relatório. <button type="button" className="underline" onClick={() => setSugRec({ proximos: semanaAtual.recomendacoes ?? [], fechamento: semanaAtual.fechamento ?? "", marca: semanaAtual.marca })}>Editar</button> · <button type="button" className="underline" onClick={() => guardarRec(null)}>Remover e voltar às ações digitadas</button></p>
        )}
        {minhas.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Ligue uma conta para ver a prévia.</p>
        ) : carregando ? (
          <p className="p-4 text-sm text-muted-foreground">Carregando números...</p>
        ) : "erro" in entrada ? (
          <p className="p-4 text-sm text-amber-600 dark:text-amber-400">{entrada.erro}</p>
        ) : aba === "previa" ? (
          editando ? (
            <div className="space-y-2 p-3">
              <Textarea value={rascunho} onChange={(e) => setRascunho(e.target.value)} rows={18} className="font-mono text-sm leading-relaxed" aria-label="Editar relatório" autoFocus />
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" disabled={salvando || !rascunho.trim()} onClick={salvarEdicao}>{salvando ? "Salvando..." : "Salvar edição"}</Button>
                <Button size="sm" variant="ghost" disabled={salvando} onClick={() => setEditando(false)}>Cancelar</Button>
                <span className="text-xs text-muted-foreground">Gerar de novo refaz o texto e descarta esta edição.</span>
              </div>
            </div>
          ) : (
            <pre role="button" tabIndex={0} title="Clique para editar" onClick={abrirEdicao} onKeyDown={(e) => { if (e.key === "Enter") abrirEdicao(); }}
              className="max-h-[420px] cursor-text overflow-auto whitespace-pre-wrap p-4 text-sm leading-relaxed hover:bg-muted/40">{texto}</pre>
          )
        ) : (
          <div className="space-y-4 overflow-x-auto p-3">
            {entrada.plataformas.flatMap((p) => p.campanhas.map((c) => (
              <div key={`${p.rede}|${c.nome}`}>
                <p className="mb-2 flex items-center gap-2 text-sm font-medium"><Logo rede={p.rede} size={16} />{c.nome}</p>
                <table className="w-full min-w-[420px] text-sm tabular-nums">
                  <thead><tr className="border-b text-left text-muted-foreground"><th className="py-1.5 font-medium">Métrica</th><th className="font-medium">Valor</th><th className="font-medium">Var.</th></tr></thead>
                  <tbody>{p.metricas.map((m) => {
                    const def = METRICAS[p.rede][m];
                    const a = def ? calcular(def, c.atual) : { v: null, faltando: true };
                    const b = def && c.anterior ? calcular(def, c.anterior) : null;
                    const v = def && !a.faltando ? variacao(a.v, b && !b.faltando ? b.v : null) : null;
                    return (
                      <tr key={m} className="border-b last:border-0">
                        <td className="py-1.5">{m}</td>
                        <td>{!def || a.faltando ? <span className="text-muted-foreground">sem dado</span> : formatar(a.v, def.fmt)}</td>
                        <td className={v === null ? "text-muted-foreground" : v < 0 ? "text-red-600" : "text-emerald-600"}>{v === null ? "—" : textoVariacao(v).trim().replace(/[()]/g, "")}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            )))}
          </div>
        )}
      </div>
    </div>
  );
}
