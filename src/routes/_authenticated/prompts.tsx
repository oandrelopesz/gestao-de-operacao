import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Clapperboard, Copy, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ClienteSelect, type ClienteSelectCliente } from "@/components/ClienteSelect";
import { MensagemBusca } from "@/components/MensagemBusca";
import { supabase } from "@/integrations/supabase/client";
import { useCachedState, hasCached } from "@/lib/pageCache";
import { CACHE_KEYS, loadClientesLite, loadPromptsEdicao, type PromptEdicao } from "@/lib/data";
import { useBusca } from "@/lib/useBusca";
import { useEstadoF5 } from "@/lib/estadoF5";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/prompts")({
  component: PromptsPage,
});

function PromptsPage() {
  const [prompts, setPrompts] = useCachedState<PromptEdicao[]>(CACHE_KEYS.prompts, []);
  const [clientes, setClientes] = useCachedState<ClienteSelectCliente[]>(CACHE_KEYS.clientesLite, []);
  const [loading, setLoading] = useState(!hasCached(CACHE_KEYS.prompts));
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useEstadoF5("busca", "");
  const [filtroCliente, setFiltroCliente] = useEstadoF5<string | null>("cliente", null);
  const [dialog, setDialog] = useState<{ prompt?: PromptEdicao } | null>(null);
  const [toDelete, setToDelete] = useState<PromptEdicao | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = async () => {
    try {
      setPrompts(await loadPromptsEdicao());
      setErro(null);
    } catch (error: any) {
      setErro(String(error?.message ?? error));
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    loadClientesLite().then(setClientes).catch((e) => toast.error(`Clientes: ${e.message}`));
    return () => clearTimeout(relogio.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clientesComPrompt = useMemo(
    () => [...new Map(prompts.map((p) => [p.cliente_id, { id: p.cliente_id, nome: p.cliente_nome }])).values()],
    [prompts],
  );
  // O cliente filtrado pode ter saído (churn) ou perdido o último prompt: aí o filtro deixa de valer
  const filtro = clientesComPrompt.some((c) => c.id === filtroCliente) ? filtroCliente : null;
  const daTela = useMemo(() => (filtro ? prompts.filter((p) => p.cliente_id === filtro) : prompts), [prompts, filtro]);
  const resultado = useBusca(daTela, busca, (p) => [p.titulo, p.cliente_nome, p.conteudo]);

  const copiar = async (p: PromptEdicao) => {
    try {
      await navigator.clipboard.writeText(p.conteudo);
      setCopiado(p.id);
      clearTimeout(relogio.current);
      relogio.current = setTimeout(() => setCopiado(null), 2000);
    } catch {
      toast.error("Não foi possível copiar");
    }
  };

  const apagar = async () => {
    if (!toDelete) return;
    const { error } = await supabase.from("prompts_edicao" as any).delete().eq("id", toDelete.id);
    if (error) toast.error(error.message);
    else {
      toast.success("Prompt apagado");
      setPrompts((prev) => prev.filter((p) => p.id !== toDelete.id));
    }
    setToDelete(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Prompts para edição</h1>
          <p className="text-muted-foreground text-sm">O padrão de edição de vídeo de cada cliente, pronto para copiar e colar na IA.</p>
        </div>
        <Button className="gap-2" onClick={() => setDialog({})}>
          <Plus size={18} /> Novo prompt
        </Button>
      </div>

      {erro && (
        <Card className="border-destructive/40"><CardContent className="p-4 text-sm text-destructive">{erro}</CardContent></Card>
      )}

      {prompts.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
            <Input placeholder="Buscar por título, cliente ou texto..." className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          <ClienteSelect
            aria-label="Filtrar por cliente"
            className="sm:w-64"
            clientes={clientesComPrompt}
            value={filtro}
            onChange={setFiltroCliente}
            opcaoVazia="Todos os clientes"
          />
        </div>
      )}

      <MensagemBusca resultado={resultado} />
      {prompts.length === 0 && !loading && !erro && (
        <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
          <div className="bg-muted rounded-full p-4"><Clapperboard size={36} className="text-muted-foreground" /></div>
          <h2 className="text-lg font-medium">Nenhum prompt salvo</h2>
          <p className="text-muted-foreground max-w-xs text-sm">Guarde aqui o design system, os motions e os limites de edição de cada cliente.</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {resultado.itens.map((p) => (
          <Card key={p.id} data-prompt className="flex min-w-0 flex-col">
            <button type="button" onClick={() => setDialog({ prompt: p })} className="min-w-0 flex-1 space-y-1.5 rounded-t-[inherit] p-4 text-left" title="Abrir prompt">
              <h2 className="font-semibold leading-snug break-words line-clamp-2">{p.titulo}</h2>
              <p className="text-xs font-medium text-muted-foreground truncate">{p.cliente_nome}</p>
              <p className="text-sm text-muted-foreground whitespace-pre-line break-words line-clamp-4">{p.conteudo}</p>
            </button>
            <CardContent className="flex items-center gap-1.5 p-4 pt-0">
              <Button className="flex-1 gap-2" onClick={() => copiar(p)}>
                {copiado === p.id ? <><Check size={16} /> Copiado</> : <><Copy size={16} /> Copiar</>}
              </Button>
              <Button variant="ghost" size="icon" onClick={() => setDialog({ prompt: p })} aria-label="Editar" title="Editar"><Pencil size={16} /></Button>
              <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={() => setToDelete(p)} aria-label="Apagar" title="Apagar"><Trash2 size={16} /></Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {dialog && (
        <PromptDialog
          key={dialog.prompt?.id ?? "novo"}
          prompt={dialog.prompt}
          clienteInicial={filtro}
          clientes={clientes}
          onClose={() => setDialog(null)}
          onSaved={load}
        />
      )}

      <AlertDialog open={!!toDelete} onOpenChange={(o) => { if (!o) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar "{toDelete?.titulo}"?</AlertDialogTitle>
            <AlertDialogDescription>O prompt é apagado de vez. Não há como desfazer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={apagar} className="bg-destructive hover:bg-destructive/90">Apagar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PromptDialog({ prompt, clienteInicial, clientes, onClose, onSaved }: {
  prompt?: PromptEdicao;
  clienteInicial: string | null;
  clientes: ClienteSelectCliente[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [titulo, setTitulo] = useState(prompt?.titulo ?? "");
  const [clienteId, setClienteId] = useState<string | null>(prompt?.cliente_id ?? clienteInicial);
  const [conteudo, setConteudo] = useState(prompt?.conteudo ?? "");
  const [saving, setSaving] = useState(false);

  // Cliente pausado não vem na lista dos seletores, mas o prompt dele continua editável
  const opcoes = useMemo(
    () => (prompt && !clientes.some((c) => c.id === prompt.cliente_id)
      ? [...clientes, { id: prompt.cliente_id, nome: prompt.cliente_nome }]
      : clientes),
    [clientes, prompt],
  );

  // Com texto alterado, clique fora e Esc não fecham: um prompt longo não se perde por engano
  const alterado = titulo !== (prompt?.titulo ?? "") || conteudo !== (prompt?.conteudo ?? "");
  const segurar = (e: Event) => { if (alterado) e.preventDefault(); };

  const save = async () => {
    if (!titulo.trim()) { toast.error("Dê um título ao prompt"); return; }
    if (!clienteId) { toast.error("Escolha o cliente"); return; }
    if (!conteudo.trim()) { toast.error("Escreva ou cole o prompt"); return; }
    setSaving(true);
    const linha = { titulo: titulo.trim(), cliente_id: clienteId, conteudo };
    const tabela = supabase.from("prompts_edicao" as any);
    const { error } = prompt ? await tabela.update(linha as any).eq("id", prompt.id) : await tabela.insert([linha] as any);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Prompt salvo");
    onClose();
    await onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-2xl sm:max-h-[90vh] sm:overflow-y-auto" onInteractOutside={segurar} onEscapeKeyDown={segurar}>
        <DialogHeader>
          <DialogTitle>{prompt ? "Editar prompt" : "Novo prompt"}</DialogTitle>
          <DialogDescription>O texto é copiado exatamente como você salvar.</DialogDescription>
        </DialogHeader>
        <form className="min-w-0 space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="space-y-2">
            <Label htmlFor="pe-titulo">Título</Label>
            <Input id="pe-titulo" placeholder="Ex.: Reels com legenda animada" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pe-cliente">Cliente</Label>
            <ClienteSelect id="pe-cliente" clientes={opcoes} value={clienteId} onChange={setClienteId} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pe-conteudo">Prompt</Label>
            <Textarea id="pe-conteudo" className="min-h-[40vh] leading-relaxed" placeholder="Cole aqui o prompt: design system, elementos, motions, limites..." value={conteudo} onChange={(e) => setConteudo(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>Cancelar</Button>
            <Button type="submit" disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
