import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, CheckSquare, Eye, EyeOff, File as IconeArquivo, FileAudio, FileVideo, Image as IconeImagem, Loader2, Mic, Paperclip, Search, Send, Sparkles, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { GravadorAudio } from "@/components/atendimento/GravadorAudio";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAgencias } from "@/lib/agencias";
import { useEstadoF5 } from "@/lib/estadoF5";
import { useBusca } from "@/lib/useBusca";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { enviarAvulsa, melhorarTextoSolto, type Anexo } from "@/lib/atendimentoApi";
import { apagarR2, enviarR2 } from "@/lib/r2";
import { AgendadasDialog, ATALHOS, diaH } from "@/components/atendimento/AgendadasDialog";
import { formatarHorario } from "@/components/atendimento/CartaoSugestao";
import { listarClientes, type ClienteRel } from "@/lib/relatoriosApi";

const t = (nome: string) => supabase.from(nome as any) as any;
const msg = (e: unknown, padrao: string) => (e instanceof Error ? e.message : padrao);
type Destino = { jid: string; nome: string; tipo: string };
type Arquivo = { id: string; file: File; mime: string; documento: boolean; legenda: string };
const MAX_ARQUIVOS = 10, MAX_BYTES = 100 * 1024 * 1024, LIMITE_MIDIA = 16 * 1024 * 1024;
const MIME_POR_EXT: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska", mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", aac: "audio/aac", pdf: "application/pdf" };
const mimeDe = (f: File) => (f.type || MIME_POR_EXT[f.name.split(".").pop()?.toLowerCase() ?? ""] || "application/octet-stream").toLowerCase();
/** Só jpeg, png e webp o WhatsApp desenha como foto; o resto de imagem sai como documento (igual à função `atendimento`). */
const comoFoto = (m: string) => ["image/jpeg", "image/png", "image/webp"].includes(m);
const tamanhoTxt = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const nomeSeguro = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]/g, "_").slice(-100);
/** Como o arquivo vai sair no WhatsApp, para o rótulo da lista. */
function saida(a: Arquivo): { rotulo: string; Icone: typeof IconeArquivo } {
  if (a.documento) return { rotulo: "Documento", Icone: IconeArquivo };
  if (a.mime.startsWith("video/")) return { rotulo: "Vídeo", Icone: FileVideo };
  if (a.mime.startsWith("audio/")) return { rotulo: "Áudio gravado na hora", Icone: FileAudio };
  if (comoFoto(a.mime)) return { rotulo: "Foto", Icone: IconeImagem };
  return { rotulo: "Documento", Icone: IconeArquivo };
}
type Tipo = "todos" | "grupo" | "contato" | "sem";
const TIPOS: [Tipo, string][] = [["todos", "Todos"], ["grupo", "Grupos"], ["contato", "Contatos"], ["sem", "Sem destino"]];

/** Mensagem avulsa: escolhe clientes (grupo ou contato ligado a cada um), escreve, melhora com IA, envia já ou agenda. Sem precisar de sugestão do Grok. */
export function MensagensLista({ onMudou }: { onMudou: () => void }) {
  const { agencias, meta } = useAgencias();
  const [clientes, setClientes] = useState<ClienteRel[]>([]);
  const [destinos, setDestinos] = useState<Record<string, Destino>>({});
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useEstadoF5("msg_busca", "");
  const [agencia, setAgencia] = useEstadoF5("msg_agencia", "Todas");
  const [tipo, setTipo] = useEstadoF5<Tipo>("msg_tipo", "todos");
  const [verOcultos, setVerOcultos] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [agendadas, setAgendadas] = useState<Record<string, string[]>>({}); // cliente_id -> horários (ISO) das mensagens ainda por sair
  const [rascunhos, setRascunhos] = useState<Record<string, string>>({});
  const [gerenciar, setGerenciar] = useState<{ id: string; nome: string } | null>(null); // cliente cujas agendadas estão abertas para mudar ou cancelar

  const [para, setPara] = useState<string[] | null>(null);
  const [texto, setTexto] = useState("");
  const [antesIA, setAntesIA] = useState<string | null>(null);
  const [pedidoIA, setPedidoIA] = useState("");
  const [melhorando, setMelhorando] = useState(false);
  const [quando, setQuando] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [porCliente, setPorCliente] = useState(false); // true: cada cliente leva o próprio rascunho
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [subida, setSubida] = useState<number | null>(null); // 0..1 enquanto sobem os arquivos para o R2
  const [gravando, setGravando] = useState(false); // gravador do diálogo em uso: segura o envio até parar
  const [gravarAoAbrir, setGravarAoAbrir] = useState(false); // veio do clipe do cartão: já começa a gravar
  const seletor = useRef<HTMLInputElement>(null);
  const alvo = useRef<{ id: string; texto: string } | null>(null); // cartão que abriu o seletor de arquivo

  const carregar = useCallback(async () => {
    try {
      const [c, o, d, a, rel] = await Promise.all([listarClientes(), t("atendimento_ocultos").select("cliente_id"), t("relatorios_envio_destinos").select("cliente_id, jid, nome, tipo"), t("atendimento_sugestoes").select("cliente_id, agendada_para").eq("estado", "agendada").not("cliente_id", "is", null).not("agendada_para", "is", null).order("agendada_para"), t("relatorios_envio_agendamentos").select("quando, clientes").eq("estado", "agendado")]);
      if (d.error) throw d.error;
      if (o.error) throw o.error;
      if (a.error) throw a.error;
      const ag: Record<string, string[]> = {};
      for (const r of a.data ?? []) (ag[r.cliente_id] ??= []).push(r.agendada_para);
      // relatórios agendados na aba Relatórios também contam como mensagem agendada do cliente
      for (const r of rel.data ?? []) for (const id of r.clientes ?? []) (ag[id] ??= []).push(r.quando);
      for (const k in ag) ag[k].sort();
      setAgendadas(ag);
      setClientes(c); setOcultos(new Set((o.data ?? []).map((r: any) => r.cliente_id)));
      setDestinos(Object.fromEntries((d.data ?? []).map((r: any) => [r.cliente_id, { jid: r.jid, nome: r.nome, tipo: r.tipo }])));
    } catch (e) { toast.error(msg(e, "Não foi possível carregar.")); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const agLabel = useCallback((c: ClienteRel) => meta(c.agencia)?.label ?? c.agencia, [meta]);
  const base = useMemo(() => clientes.filter((c) => {
    if (ocultos.has(c.id) !== verOcultos || (agencia !== "Todas" && agLabel(c) !== agencia)) return false;
    const d = destinos[c.id];
    return tipo === "todos" ? true : tipo === "sem" ? !d : d?.tipo === tipo;
  }), [clientes, ocultos, verOcultos, agencia, tipo, destinos, agLabel]);
  const lista = useBusca(base, busca, (c) => [c.nome, destinos[c.id]?.nome ?? ""]).itens;
  const enviaveis = lista.filter((c) => destinos[c.id]);
  const marcados = [...sel].filter((id) => destinos[id]);
  const comRascunho = marcados.filter((id) => (rascunhos[id] ?? "").trim());
  const alternar = (id: string, v: boolean) => setSel((p) => { const n = new Set(p); if (v) n.add(id); else n.delete(id); return n; });

  const ocultar = async (c: ClienteRel, v: boolean) => {
    try {
      const r = v ? await t("atendimento_ocultos").upsert({ cliente_id: c.id }) : await t("atendimento_ocultos").delete().eq("cliente_id", c.id);
      if (r.error) throw r.error;
      setOcultos((p) => { const n = new Set(p); if (v) n.add(c.id); else n.delete(c.id); return n; });
      setSel((p) => { const n = new Set(p); n.delete(c.id); return n; });
    } catch (e) { toast.error(msg(e, "Não foi possível ocultar.")); }
  };
  const abrir = (ids: string[], inicial = "", agendar = false, individual = false) => { setTexto(inicial); setAntesIA(null); setPedidoIA(""); setQuando(agendar ? diaH(1, 9) : ""); setPorCliente(individual); setArquivos([]); setSubida(null); setGravando(false); setGravarAoAbrir(false); setPara(ids); };
  /** Transforma os arquivos escolhidos em anexos, respeitando o limite de quantidade e de tamanho. */
  const montar = (lista: File[], jaTem: number): Arquivo[] => {
    const novos: Arquivo[] = [];
    for (const file of lista) {
      if (jaTem + novos.length >= MAX_ARQUIVOS) { toast.error(`No máximo ${MAX_ARQUIVOS} arquivos por mensagem.`); break; }
      if (file.size > MAX_BYTES) { toast.error(`${file.name} passa de 100 MB.`); continue; }
      const mime = mimeDe(file);
      // acima de 16 MB o WhatsApp recusa foto, vídeo e áudio normais: já vai como documento
      novos.push({ id: crypto.randomUUID(), file, mime, documento: file.size > LIMITE_MIDIA, legenda: "" });
    }
    return novos;
  };
  const anexar = (lista: FileList | File[] | null) => { if (lista?.length) setArquivos((p) => [...p, ...montar(Array.from(lista), p.length)]); };
  /** Clipe do cartão: escolhe o tipo, o seletor abre já filtrado, e o diálogo de envio abre com o arquivo. */
  const escolherTipo = (c: ClienteRel, accept: string, rascunho: string) => {
    alvo.current = { id: c.id, texto: rascunho };
    if (!seletor.current) return;
    seletor.current.accept = accept;
    seletor.current.click();
  };
  const aoEscolher = (lista: FileList | null) => {
    const a = alvo.current, files = Array.from(lista ?? []);
    if (!a || !files.length) return;
    abrir([a.id], a.texto);
    setArquivos(montar(files, 0));
  };
  const melhorar = async () => {
    if (!texto.trim()) { toast.error("Escreva a mensagem primeiro."); return; }
    setMelhorando(true);
    try { const novo = await melhorarTextoSolto(texto, pedidoIA); setAntesIA(texto); setTexto(novo); setPedidoIA(""); if (novo.trim() === texto.trim()) toast.info("A IA não achou o que mudar neste texto."); else toast.success("Texto melhorado. Use Desfazer se não gostar."); }
    catch (e) { toast.error(msg(e, "Não foi possível melhorar com a IA.")); }
    finally { setMelhorando(false); }
  };
  const enviar = async (agendar: boolean) => {
    if (!para || (!porCliente && !texto.trim() && !arquivos.length)) { toast.error("Escreva a mensagem ou anexe um arquivo."); return; }
    let data: Date | null = null;
    if (agendar) {
      data = quando ? new Date(quando) : null;
      if (!data || !data.getTime() || data.getTime() < Date.now() + 60_000) { toast.error("Escolha um horário futuro."); return; }
    }
    setEnviando(true);
    const subidos: Anexo[] = [];
    let saiuAlgum = false;
    try {
      for (let i = 0; i < arquivos.length; i++) {
        const a = arquivos[i], caminho = `${crypto.randomUUID()}-${nomeSeguro(a.file.name) || "arquivo"}`;
        setSubida(i / arquivos.length);
        await enviarR2("atendimento", caminho, a.file, a.mime, (f) => setSubida((i + f) / arquivos.length));
        subidos.push({ chave: `atendimento/${caminho}`, nome: a.file.name, mime: a.mime, tamanho: a.file.size, documento: a.documento, ...(a.legenda.trim() ? { legenda: a.legenda.trim() } : {}) });
      }
      setSubida(null);
      const r = { agendadas: 0, sem_destino: [] as string[] };
      if (porCliente) {
        for (const id of para) {
          const x = (rascunhos[id] ?? "").trim();
          if (!x) continue;
          const u = await enviarAvulsa([id], x, data, subidos);
          r.agendadas += u.agendadas; r.sem_destino.push(...u.sem_destino);
        }
      } else {
        const u = await enviarAvulsa(para, texto.trim(), data, subidos);
        r.agendadas = u.agendadas; r.sem_destino = u.sem_destino;
      }
      saiuAlgum = r.agendadas > 0;
      if (r.sem_destino.length) toast.warning(`Sem destino, ficaram de fora: ${r.sem_destino.join(", ")}`);
      const quandoTxt = data ? ` para ${data.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "";
      if (r.agendadas) toast.success(data ? `${r.agendadas} agendada${r.agendadas > 1 ? "s" : ""}${quandoTxt}` : r.agendadas === 1 ? "Enviando…" : `${r.agendadas} enviando, com pausa de 20 a 60 s entre elas`);
      setSel((p) => new Set([...p].filter((i) => !para.includes(i))));
      setRascunhos((p) => Object.fromEntries(Object.entries(p).filter(([i]) => !para.includes(i))));
      setPara(null); onMudou(); void carregar();
    } catch (e) {
      toast.error(msg(e, "Não foi possível enviar."));
      if (!saiuAlgum && subidos.length) void apagarR2("atendimento", subidos.map((a) => a.chave.slice("atendimento/".length))).catch(() => {}); // nada usa os arquivos subidos
    }
    finally { setEnviando(false); setSubida(null); }
  };

  const chip = (ativo: boolean) => cn("rounded-full border px-3 py-1 text-sm", ativo ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted");
  const nomes = para?.map((id) => clientes.find((c) => c.id === id)?.nome).filter(Boolean) as string[] | undefined;
  return (
    <div className={cn("space-y-3", marcados.length > 0 && "pb-28 md:pb-20")}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-[260px]">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input placeholder="Buscar cliente, grupo ou contato..." className="h-9 pl-8 text-sm" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        {TIPOS.map(([id, nome]) => <button key={id} type="button" className={chip(tipo === id)} onClick={() => setTipo(id)}>{nome}</button>)}
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={chip(verOcultos)} onClick={() => setVerOcultos(!verOcultos)}>Ocultos · {ocultos.size}</button>
        {["Todas", ...agencias.map((a) => a.label)].map((a) => <button key={a} type="button" className={chip(agencia === a)} onClick={() => setAgencia(a)}>{a}</button>)}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {lista.map((c) => {
          const d = destinos[c.id];
          const rascunho = rascunhos[c.id] ?? "";
          return (
            <div key={c.id} className="flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3">
              <div className="flex items-start gap-2">
                <Checkbox className="mt-0.5" checked={sel.has(c.id)} disabled={!d} onCheckedChange={(v) => alternar(c.id, v === true)} aria-label={`Selecionar ${c.nome}`} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.nome}</p>
                  <p className="truncate text-xs text-muted-foreground">{agLabel(c)}</p>
                </div>
                <Button size="icon" variant="ghost" className="-mr-1 -mt-1 h-7 w-7 shrink-0" title={ocultos.has(c.id) ? "Reexibir" : "Ocultar"} aria-label={ocultos.has(c.id) ? "Reexibir" : "Ocultar"} onClick={() => void ocultar(c, !ocultos.has(c.id))}>
                  {ocultos.has(c.id) ? <Eye size={14} /> : <EyeOff size={14} />}
                </Button>
              </div>
              {agendadas[c.id]?.length ? <Badge role="button" tabIndex={0} onClick={() => setGerenciar({ id: c.id, nome: c.nome })} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setGerenciar({ id: c.id, nome: c.nome }); } }} className="max-w-full cursor-pointer justify-start gap-1 truncate border-amber-500/40 bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300" title={`${agendadas[c.id].map(formatarHorario).join(" · ")} — clique para alterar ou cancelar`}><CalendarClock size={12} className="shrink-0" /><span className="truncate">Mensagem agendada: {formatarHorario(agendadas[c.id][0])}{agendadas[c.id].length > 1 ? ` (+${agendadas[c.id].length - 1})` : ""}</span></Badge> : null}
              {d ? <Badge variant="secondary" className="max-w-full justify-start truncate">{d.tipo === "grupo" ? "Grupo" : "Contato"}: {d.nome}</Badge> : <Badge variant="outline" className="max-w-full justify-start whitespace-normal text-destructive">Sem destino (ligue na subaba Clientes)</Badge>}
              <Textarea value={rascunho} disabled={!d} rows={3} className="resize-y text-sm" placeholder="Escreva a mensagem..." aria-label={`Mensagem para ${c.nome}`}
                onChange={(e) => setRascunhos((p) => ({ ...p, [c.id]: e.target.value }))} />
              <div className="flex flex-wrap justify-end gap-1.5">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="icon" variant="outline" className="h-8 w-8" disabled={!d} title="Anexar áudio, imagem, vídeo ou arquivo" aria-label={`Anexar arquivo para ${c.nome}`}><Paperclip size={14} /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => escolherTipo(c, "audio/*", rascunho)}><FileAudio size={14} className="mr-2" /> Áudio</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => { abrir([c.id], rascunho); setGravarAoAbrir(true); }}><Mic size={14} className="mr-2" /> Gravar áudio</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => escolherTipo(c, "image/*", rascunho)}><IconeImagem size={14} className="mr-2" /> Imagem</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => escolherTipo(c, "video/*", rascunho)}><FileVideo size={14} className="mr-2" /> Vídeo</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => escolherTipo(c, "*/*", rascunho)}><IconeArquivo size={14} className="mr-2" /> Arquivo</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={!d} onClick={() => abrir([c.id], rascunho, true)}><CalendarClock size={14} /> Agendar</Button>
                <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={!d} onClick={() => abrir([c.id], rascunho)}><Send size={14} /> Enviar</Button>
              </div>
            </div>
          );
        })}
        {lista.length === 0 && <p className="col-span-full rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Nenhum cliente neste filtro.</p>}
      </div>

      {marcados.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] md:bottom-5 md:left-1/2 md:right-auto md:w-[calc(100%-2rem)] md:max-w-3xl md:-translate-x-1/2 md:px-0 md:pb-0">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-popover px-3 py-2 shadow-xl">
            <span className="flex items-center gap-1.5 text-sm font-semibold"><CheckSquare size={15} className="text-primary" />{marcados.length} {marcados.length === 1 ? "selecionado" : "selecionados"}</span>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {enviaveis.some((c) => !sel.has(c.id)) ? (
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setSel(new Set([...sel, ...enviaveis.map((c) => c.id)]))}>Selecionar todos ({enviaveis.length})</Button>
              ) : (
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setSel(new Set())}>Limpar seleção</Button>
              )}
              {comRascunho.length > 0 && <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => abrir(comRascunho, "", true, true)}><CalendarClock size={13} /> Agendar rascunhos ({comRascunho.length})</Button>}
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => abrir(marcados, "", true)}><CalendarClock size={13} /> Agendar mesma mensagem</Button>
              <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => abrir(marcados)}><Send size={13} /> Escrever mensagem</Button>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setSel(new Set())} title="Limpar seleção" aria-label="Limpar seleção"><X size={15} /></Button>
            </div>
          </div>
        </div>
      )}
      {marcados.length === 0 && enviaveis.length > 0 && (
        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => setSel(new Set(enviaveis.map((c) => c.id)))}><CheckSquare size={13} /> Selecionar todos ({enviaveis.length})</Button>
      )}

      <input ref={seletor} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="seletor-cartao" onChange={(e) => { aoEscolher(e.target.files); e.target.value = ""; }} />
      <Dialog open={!!para} onOpenChange={(v) => { if (!v && !enviando && !melhorando) setPara(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{porCliente ? "Rascunhos para" : "Mensagem para"} {para?.length} {para?.length === 1 ? "cliente" : "clientes"}</DialogTitle></DialogHeader>
          {nomes && <p className="line-clamp-2 text-xs text-muted-foreground">{nomes.join(", ")}</p>}
          {porCliente ? (
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 text-xs">
              {para?.map((id) => <li key={id} className="truncate"><span className="font-medium">{clientes.find((c) => c.id === id)?.nome}</span>: <span className="text-muted-foreground">{(rascunhos[id] ?? "").trim()}</span></li>)}
            </ul>
          ) : (<>
            <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={7} placeholder="Escreva a mensagem. Use @Nome para marcar alguém do grupo." aria-label="Texto da mensagem" />
            <div className="flex flex-wrap items-center gap-2">
              <Input value={pedidoIA} onChange={(e) => setPedidoIA(e.target.value)} placeholder="O que mudar? (opcional)" aria-label="O que a IA deve mudar" className="h-9 min-w-0 flex-1 basis-40 text-sm" disabled={melhorando} />
              <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5" disabled={melhorando || !texto.trim()} onClick={() => void melhorar()}>
                {melhorando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles size={14} />} Melhorar com IA
              </Button>
              {antesIA !== null && <Button type="button" size="sm" variant="ghost" className="h-9 gap-1.5" onClick={() => { setTexto(antesIA); setAntesIA(null); }}><Undo2 size={14} /> Desfazer</Button>}
            </div>
          </>)}
          <div className="space-y-2 rounded-md border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">Arquivos{para && para.length > 1 ? " (vão para todos)" : ""}: fotos, vídeos, áudios e documentos</span>
              <div className="flex flex-wrap items-center gap-1.5">
              <GravadorAudio auto={gravarAoAbrir} disabled={enviando} onGravando={setGravando} onGravado={(f) => anexar([f])} />
              <Button asChild type="button" size="sm" variant="outline" className="h-8 gap-1.5">
                <label className={cn("cursor-pointer", enviando && "pointer-events-none opacity-50")}>
                  <Paperclip size={14} /> Anexar
                  <input type="file" multiple className="sr-only" aria-label="Anexar arquivos" disabled={enviando} onChange={(e) => { anexar(e.target.files); e.target.value = ""; }} />
                </label>
              </Button>
              </div>
            </div>
            {arquivos.length > 0 && (
              <ul className="max-h-48 space-y-1.5 overflow-y-auto">
                {arquivos.map((a) => {
                  const { rotulo, Icone } = saida(a);
                  const podeDoc = (a.mime.startsWith("image/") || a.mime.startsWith("video/")) && a.file.size <= LIMITE_MIDIA;
                  return (
                    <li key={a.id} className="flex flex-wrap items-center gap-2 rounded-md bg-muted/50 px-2 py-1.5 text-xs">
                      <Icone size={16} className="shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium" title={a.file.name}>{a.file.name}</p>
                        <p className="text-muted-foreground">{tamanhoTxt(a.file.size)} · {rotulo}{a.file.size > LIMITE_MIDIA ? " (grande demais para mídia normal)" : ""}</p>
                      </div>
                      {podeDoc && (
                        <label className="flex shrink-0 cursor-pointer items-center gap-1.5">
                          <Checkbox checked={a.documento} disabled={enviando} onCheckedChange={(v) => setArquivos((p) => p.map((x) => (x.id === a.id ? { ...x, documento: v === true } : x)))} aria-label={`Enviar ${a.file.name} como documento`} />
                          Como documento
                        </label>
                      )}
                      <Button type="button" size="icon" variant="ghost" className="h-7 w-7 shrink-0" disabled={enviando} aria-label={`Remover ${a.file.name}`} onClick={() => setArquivos((p) => p.filter((x) => x.id !== a.id))}><X size={14} /></Button>
                      <Input className="h-8 w-full basis-full bg-background text-xs" maxLength={1000} disabled={enviando} value={a.legenda} placeholder={a.mime.startsWith("audio/") && !a.documento ? "Mensagem depois deste áudio (opcional)" : "Mensagem só deste arquivo (opcional)"} aria-label={`Mensagem de ${a.file.name}`} onChange={(e) => setArquivos((p) => p.map((x) => (x.id === a.id ? { ...x, legenda: e.target.value } : x)))} />
                    </li>
                  );
                })}
              </ul>
            )}
            {subida !== null && <div className="space-y-1" role="status"><div className="h-1.5 overflow-hidden rounded bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${Math.round(subida * 100)}%` }} /></div><p className="text-xs text-muted-foreground">Subindo arquivos… {Math.round(subida * 100)}%</p></div>}
          </div>
          <div className="space-y-2 rounded-md border p-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Agendar para
              <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm text-foreground" aria-label="Data e hora do envio" />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ATALHOS.map(([nome, dias, h]) => <button key={nome} type="button" className={chip(quando === diaH(dias, h))} onClick={() => setQuando(diaH(dias, h))}>{nome}</button>)}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">As mensagens saem uma a uma, com pausa de 20 a 60 s entre elas, no horário marcado. Áudio sai como se você tivesse gravado na hora; o texto principal vai de legenda na primeira foto, vídeo ou documento; se algum arquivo tiver mensagem própria, o texto principal vai antes, sozinho. A IA não inventa número: só usa os que estão no texto ou no seu pedido.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="flex-1" disabled={enviando || melhorando || gravando || !quando || (!porCliente && !texto.trim() && !arquivos.length)} onClick={() => void enviar(true)}>
              {enviando ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CalendarClock className="mr-1.5 h-4 w-4" />} Agendar
            </Button>
            <Button type="button" variant="outline" className="flex-1" disabled={enviando || melhorando || gravando || (!porCliente && !texto.trim() && !arquivos.length)} onClick={() => void enviar(false)}>
              <Send className="mr-1.5 h-4 w-4" /> Enviar agora
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <AgendadasDialog clienteIds={gerenciar ? [gerenciar.id] : null} titulo={`Agendamentos de ${gerenciar?.nome ?? ""}`} onFechar={() => setGerenciar(null)} onMudou={() => { void carregar(); onMudou(); }} />
    </div>
  );
}
