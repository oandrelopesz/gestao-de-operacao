import { useEffect, useState } from "react";
import { ArrowLeft, Check, ChevronDown, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { REDES, NOME_REDE, type Rede } from "@/lib/relatoriosCalculo";
import { criarConta, destinoDoCliente, ligarConta, salvarDestino, type ClienteRel, type ContaRel, type DestinoEnvio as Destino } from "@/lib/relatoriosApi";
import { DestinoEnvio } from "./DestinoEnvio";
import { Logo } from "./Logo";

export const GRUPO_ROTULO: Record<Rede, string> = { meta: "Business Manager", google: "Login do Google", tiktok: "Business Center" };
type Ligacao = Partial<Record<Rede, string>>; // plataforma -> id da linha em relatorios_contas

/* Configurações do cliente: cada rede tem um seletor com as contas que o sistema conhece. */
export function ConfigCliente({ aberto, onFechar, cliente, contas, clientes, onSalvo, onVoltar }: {
  aberto: boolean; onFechar: () => void; cliente: ClienteRel; contas: ContaRel[]; clientes: ClienteRel[]; onSalvo: () => Promise<void> | void;
  /** Só no fluxo "Conectar contas": mostra a setinha que volta para a lista de clientes e mantém a janela aberta ao salvar. */
  onVoltar?: () => void;
}) {
  const atual: Ligacao = {};
  for (const c of contas) if (c.cliente_id === cliente.id) atual[c.plataforma] = c.id;
  const [v, setV] = useState<Ligacao>(atual);
  const [salvando, setSalvando] = useState(false);
  const [dest, setDest] = useState<Destino | null>(null);
  const [destOriginal, setDestOriginal] = useState<Destino | null>(null);
  useEffect(() => { if (aberto) setV(atual); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [aberto, cliente.id]);
  useEffect(() => {
    if (!aberto) return;
    setDest(null); setDestOriginal(null);
    void destinoDoCliente(cliente.id).then((d) => { setDest(d); setDestOriginal(d); }).catch(() => toast.error("Não foi possível ler o destino do WhatsApp."));
  }, [aberto, cliente.id]);

  const salvar = async () => {
    setSalvando(true);
    try {
      for (const r of REDES) {
        if (v[r] === atual[r]) continue;
        if (v[r]) await ligarConta(v[r]!, cliente.id, r);
        else if (atual[r]) await ligarConta(atual[r]!, null, r);
      }
      if (dest?.jid !== destOriginal?.jid) { await salvarDestino(cliente.id, dest); setDestOriginal(dest); }
      await onSalvo();
      if (onVoltar) toast.success("Salvo. Use a setinha para voltar à lista."); else onFechar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally { setSalvando(false); }
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {onVoltar && <button type="button" onClick={onVoltar} aria-label="Voltar para a lista de clientes" title="Voltar para a lista" className="rounded-md border p-1 hover:bg-muted"><ArrowLeft className="h-4 w-4" /></button>}
            Contas · {cliente.nome}
          </DialogTitle>
          <DialogDescription>Escolha a conta de cada plataforma. Fica salvo e vale para sempre.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {REDES.map((r) => (
            <div key={r} className="space-y-1.5">
              <Label className="flex items-center gap-2"><Logo rede={r} size={18} />{NOME_REDE[r]}</Label>
              <SeletorConta
                rede={r} valor={v[r]} contas={contas.filter((c) => c.plataforma === r)} clienteId={cliente.id} clientes={clientes}
                onMudar={(id) => setV((s) => { const n = { ...s }; if (id) n[r] = id; else delete n[r]; return n; })}
              />
              {r !== "google" && <NovaConta rede={r} onCriada={onSalvo} />}
              {r === "google" && contas.every((c) => c.plataforma !== "google") && (
                <p className="text-xs text-muted-foreground">As contas do Google aparecem aqui sozinhas depois do primeiro envio do script.</p>
              )}
            </div>
          ))}
          <div className="space-y-1.5 border-t pt-4">
            <Label>Enviar o relatório para (WhatsApp)</Label>
            <DestinoEnvio valor={dest} onMudar={setDest} />
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button onClick={salvar} disabled={salvando}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SeletorConta({ rede, valor, contas, clienteId, clientes, onMudar }: {
  rede: Rede; valor?: string; contas: ContaRel[]; clienteId: string; clientes: ClienteRel[]; onMudar: (id?: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const atual = contas.find((c) => c.id === valor);
  const grupos = [...new Set(contas.map((c) => c.grupo ?? "Sem grupo"))];
  const nomeCliente = (id: string | null) => clientes.find((c) => c.id === id)?.nome ?? "outro cliente";
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button type="button" className="flex h-12 w-full items-center gap-2 rounded-md border border-input bg-background px-3 text-left text-sm hover:bg-muted/50">
          {atual ? (
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{atual.conta_nome}</span><span className="block truncate text-xs text-muted-foreground">{atual.conta_id}{atual.grupo ? ` · ${atual.grupo}` : ""}</span></span>
          ) : <span className="flex-1 text-muted-foreground">Selecionar conta…</span>}
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      {/* O Dialog trava a roda do mouse fora do conteúdo dele; o popover é portado para fora, então a roda precisa ser liberada aqui. */}
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start" onWheel={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()}>
        <Command>
          <CommandInput placeholder="Buscar por nome, ID ou grupo" />
          <CommandList className="max-h-72 overflow-y-auto overscroll-contain">
            <CommandEmpty>Nenhuma conta encontrada.</CommandEmpty>
            {valor && <CommandGroup><CommandItem value="remover ligacao desligar" onSelect={() => { onMudar(undefined); setAberto(false); }}><X className="mr-2 h-4 w-4" />Desligar esta conta</CommandItem></CommandGroup>}
            {grupos.map((g) => (
              <CommandGroup key={g} heading={`${GRUPO_ROTULO[rede]}: ${g}`}>
                {contas.filter((c) => (c.grupo ?? "Sem grupo") === g).map((c) => {
                  const outro = !!c.cliente_id && c.cliente_id !== clienteId;
                  return (
                    <CommandItem key={c.id} value={`${c.conta_nome} ${c.conta_id} ${g}`} disabled={outro} onSelect={() => { onMudar(c.id); setAberto(false); }}>
                      <span className="min-w-0 flex-1"><span className="block truncate">{c.conta_nome}</span><span className="block truncate text-xs text-muted-foreground">{c.conta_id}{outro ? ` · ligada a ${nomeCliente(c.cliente_id)}` : ""}</span></span>
                      {valor === c.id && <Check className="h-4 w-4" />}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/* Meta e TikTok não sincronizam sozinhos na Fase 1: a conta é cadastrada à mão. */
function NovaConta({ rede, onCriada }: { rede: Rede; onCriada: () => Promise<void> | void }) {
  const [aberto, setAberto] = useState(false);
  const [id, setId] = useState("");
  const [nome, setNome] = useState("");
  const [grupo, setGrupo] = useState("");
  const [erro, setErro] = useState("");
  const criar = async () => {
    if (!id.trim() || !nome.trim()) { setErro("Informe o ID e o nome da conta."); return; }
    try {
      await criarConta(rede, id, nome, grupo);
      setId(""); setNome(""); setGrupo(""); setErro(""); setAberto(false);
      await onCriada();
      toast.success("Conta adicionada. Agora é só escolhê-la acima.");
    } catch (e) {
      setErro(e instanceof Error && /duplicate|unique/i.test(e.message) ? "Essa conta já está cadastrada." : e instanceof Error ? e.message : "Não foi possível adicionar.");
    }
  };
  if (!aberto) return <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline" onClick={() => setAberto(true)}><Plus className="h-3 w-3" />Adicionar conta</button>;
  return (
    <div className="space-y-2 rounded-md border p-2.5">
      <div className="grid gap-2 sm:grid-cols-2">
        <Input placeholder="ID da conta" aria-label="ID da conta" value={id} onChange={(e) => setId(e.target.value)} />
        <Input placeholder="Nome da conta" aria-label="Nome da conta" value={nome} onChange={(e) => setNome(e.target.value)} />
      </div>
      <Input placeholder={GRUPO_ROTULO[rede]} aria-label={GRUPO_ROTULO[rede]} value={grupo} onChange={(e) => setGrupo(e.target.value)} />
      {erro && <p className="text-xs text-destructive">{erro}</p>}
      <div className="flex justify-end gap-2"><Button size="sm" variant="outline" onClick={() => { setAberto(false); setErro(""); }}>Cancelar</Button><Button size="sm" onClick={criar}>Adicionar</Button></div>
    </div>
  );
}
