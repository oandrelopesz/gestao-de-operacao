import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Loader2, Send, Sparkles, Trash2, Undo2, User, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { agenciaBadgeStyle } from "@/lib/agencias";
import { jidDeContato } from "@/components/relatorios/DestinoEnvio";
import { destinoDoCliente, type DestinoEnvio as Destino } from "@/lib/relatoriosApi";
import { cn } from "@/lib/utils";
import { cancelarAgendadas, descartar, desfazerIA, escolherDestino, melhorarTexto, salvarTexto, type Sugestao } from "@/lib/atendimentoApi";

const fmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
export const formatarHorario = (iso: string | null) => (iso ? fmt.format(new Date(iso)) : "");
const msg = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado.");

interface Props {
  s: Sugestao;
  agencia: string;
  hexAgencia?: string;
  grupos: { jid: string; nome: string }[];
  selecionada: boolean;
  onSelecionar: (v: boolean) => void;
  onMudou: () => void;
  onEnviar: (id: string) => void;
  onAgendar: (id: string) => void;
}

export function CartaoSugestao({ s, agencia, hexAgencia, grupos, selecionada, onSelecionar, onMudou, onEnviar, onAgendar }: Props) {
  const editavel = s.estado === "pendente" || s.estado === "falhou";
  const [texto, setTexto] = useState(s.texto);
  const [salvo, setSalvo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [pedido, setPedido] = useState("");
  const [popAberto, setPopAberto] = useState(false);
  const [buscaGrupo, setBuscaGrupo] = useState("");
  const [numero, setNumero] = useState("");
  const [ligado, setLigado] = useState<Destino | null>(null);
  const ultimoSalvo = useRef(s.texto);
  const area = useRef<HTMLTextAreaElement>(null);

  // texto vindo do servidor (recarga, IA, desfazer) só substitui o local quando não há edição pendente
  useEffect(() => {
    if (s.texto !== ultimoSalvo.current && texto === ultimoSalvo.current) setTexto(s.texto);
    ultimoSalvo.current = s.texto;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.texto]);

  // autoajuste: 4 a 10 linhas
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
    el.style.height = `${Math.min(Math.max(el.scrollHeight, lh * 4 + 16), lh * 10 + 16)}px`;
  }, [texto]);

  const gravar = async (t: string) => {
    if (!editavel || t === ultimoSalvo.current) return;
    try {
      await salvarTexto(s.id, t);
      ultimoSalvo.current = t;
      setSalvo(true);
      setTimeout(() => setSalvo(false), 1500);
    } catch (e) { toast.error(msg(e)); }
  };
  useEffect(() => {
    if (!editavel || texto === ultimoSalvo.current) return;
    const h = setTimeout(() => void gravar(texto), 800);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);

  const melhorar = async () => {
    setOcupado(true);
    try {
      if (texto !== ultimoSalvo.current) await gravar(texto);
      const novo = await melhorarTexto(s.id, pedido);
      ultimoSalvo.current = novo;
      const igual = novo.trim() === texto.trim();
      setTexto(novo); setPedido(""); setPopAberto(false);
      if (igual) toast.info("A IA não achou o que mudar neste texto."); else toast.success("Texto melhorado. Use Desfazer se não gostar.");
      onMudou();
    } catch (e) { toast.error(msg(e)); }
    finally { setOcupado(false); }
  };
  const desfazer = async () => {
    if (!s.texto_antes_ia) return;
    try { await desfazerIA(s.id, s.texto_antes_ia); ultimoSalvo.current = s.texto_antes_ia; setTexto(s.texto_antes_ia); onMudou(); }
    catch (e) { toast.error(msg(e)); }
  };
  const descartarEsta = async () => { try { await descartar([s.id]); onMudou(); } catch (e) { toast.error(msg(e)); } };
  const cancelar = async () => { try { await cancelarAgendadas([s.id]); onMudou(); } catch (e) { toast.error(msg(e)); } };
  const escolher = async (jid: string, nome: string) => { try { await escolherDestino(s.id, jid, nome); setBuscaGrupo(""); onMudou(); } catch (e) { toast.error(msg(e)); } };

  // Destino já ligado ao cliente na subaba Clientes (grupo ou contato): um clique resolve.
  useEffect(() => {
    if (s.jid || !s.cliente_id || !editavel) return;
    let vivo = true;
    destinoDoCliente(s.cliente_id).then((d) => { if (vivo) setLigado(d); }).catch(() => {});
    return () => { vivo = false; };
  }, [s.jid, s.cliente_id, editavel]);
  const contato = jidDeContato(numero);
  const privado = s.chat_tipo === "privado";

  const candidatos = buscaGrupo.trim() ? grupos.filter((g) => g.nome.toLowerCase().includes(buscaGrupo.trim().toLowerCase())).slice(0, 8) : [];
  const Icone = s.chat_tipo === "grupo" ? Users : User;

  return (
    <div className={cn("flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3", selecionada && "border-primary")}>
      <div className="flex items-start gap-2">
        {editavel && <Checkbox checked={selecionada} onCheckedChange={(v) => onSelecionar(v === true)} aria-label={`Selecionar sugestão para ${s.cliente}`} className="mt-1" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: hexAgencia ?? "currentColor" }} />
            <span className="min-w-0 truncate font-medium">{s.cliente}</span>
            <span className="rounded border px-1.5 text-[10px]" style={agenciaBadgeStyle(hexAgencia)}>{agencia}</span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Icone className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">{s.chat_nome}</span>
          </div>
        </div>
        {salvo && <span className="shrink-0 text-[10px] text-muted-foreground" role="status">salvo</span>}
      </div>

      {!s.jid && editavel && (
        <div className="space-y-1.5 rounded-md border border-destructive/40 bg-destructive/10 p-2">
          <p className="text-xs font-medium text-destructive">{privado ? "Contato não encontrado. Informe o número ou use o destino do cliente:" : "Chat não encontrado. Escolha o grupo:"}</p>
          {ligado && <Button type="button" size="sm" variant="outline" className="h-8 max-w-full" onClick={() => void escolher(ligado.jid, ligado.nome)}><span className="truncate">Usar {ligado.tipo === "grupo" ? "grupo" : "contato"} do cliente: {ligado.nome}</span></Button>}
          <div className="flex gap-2">
            <Input value={numero} onChange={(e) => setNumero(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && contato) void escolher(contato.jid, s.chat_nome); }} placeholder="Número do contato: (61) 99999-9999" inputMode="tel" className="h-8 text-sm" aria-label="Número do contato" />
            <Button type="button" size="sm" variant="outline" className="h-8" disabled={!contato} onClick={() => contato && void escolher(contato.jid, s.chat_nome)}>Usar</Button>
          </div>
          {!privado && <Input value={buscaGrupo} onChange={(e) => setBuscaGrupo(e.target.value)} placeholder="Ou buscar grupo pelo nome..." className="h-8 text-sm" aria-label="Buscar grupo" />}
          {candidatos.length > 0 && (
            <ul className="max-h-48 overflow-y-auto rounded-md border bg-popover text-sm">
              {candidatos.map((g) => (
                <li key={g.jid}><button type="button" className="w-full truncate px-2 py-1.5 text-left hover:bg-muted" onClick={() => void escolher(g.jid, g.nome)}>{g.nome}</button></li>
              ))}
            </ul>
          )}
          {!privado && buscaGrupo.trim() && candidatos.length === 0 && <p className="text-xs text-muted-foreground">Nenhum grupo com esse nome.</p>}
        </div>
      )}

      <Textarea ref={area} value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={() => void gravar(texto)} disabled={!editavel || ocupado} rows={4} className="resize-none overflow-y-auto text-sm" aria-label={`Texto da mensagem para ${s.cliente}`} />

      {s.motivo && <p className="text-xs text-muted-foreground">{s.motivo}</p>}
      {s.aviso_mencao && <p className="text-xs text-amber-600 dark:text-amber-400">{s.aviso_mencao}</p>}
      {s.estado === "falhou" && s.erro && <p className="text-xs text-destructive">{s.erro}</p>}

      {editavel && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" disabled={!s.jid || ocupado} onClick={() => onEnviar(s.id)}><Send className="mr-1.5 h-3.5 w-3.5" />{s.estado === "falhou" ? "Tentar de novo" : "Enviar"}</Button>
          <Button size="sm" variant="outline" disabled={!s.jid || ocupado} onClick={() => onAgendar(s.id)}><CalendarClock className="mr-1.5 h-3.5 w-3.5" />Agendar</Button>
          <Popover open={popAberto} onOpenChange={setPopAberto}>
            <PopoverTrigger asChild>
              <Button size="sm" variant="outline" disabled={ocupado}>
                {ocupado ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}Melhorar com IA
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 space-y-2" align="start">
              <Input value={pedido} onChange={(e) => setPedido(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void melhorar(); }} placeholder="O que mudar? (opcional)" aria-label="O que mudar?" className="h-9 text-sm" />
              <Button size="sm" className="w-full" disabled={ocupado} onClick={() => void melhorar()}>Melhorar</Button>
            </PopoverContent>
          </Popover>
          {s.texto_antes_ia && <Button size="sm" variant="ghost" onClick={() => void desfazer()}><Undo2 className="mr-1.5 h-3.5 w-3.5" />Desfazer</Button>}
          <Button size="sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive" onClick={() => void descartarEsta()}><Trash2 className="mr-1.5 h-3.5 w-3.5" />Descartar</Button>
        </div>
      )}

      {s.estado === "agendada" && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>Agendada para {formatarHorario(s.agendada_para)}</span>
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => void cancelar()}>Cancelar</Button>
        </div>
      )}
      {s.estado === "enviando" && <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Enviando…</p>}
      {s.estado === "enviada" && <p className="text-xs text-muted-foreground">Enviada {formatarHorario(s.enviada_em)}</p>}
      {(s.estado === "descartada" || s.estado === "substituida") && <p className="text-xs text-muted-foreground">{s.estado === "descartada" ? "Descartada" : "Substituída por uma sugestão mais nova"}</p>}
    </div>
  );
}
