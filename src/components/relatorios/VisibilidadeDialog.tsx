import { useState } from "react";
import { EyeOff, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { definirOculto, type ClienteRel } from "@/lib/relatoriosApi";

/* Ocultar clientes e agências: modal com seleção em massa. Grava no banco e pede para a página recarregar. */
export function VisibilidadeDialog({ aberto, onFechar, clientes, agencias, agLabel, ocultosCli, ocultasAg, onMudou }: {
  aberto: boolean; onFechar: () => void; clientes: ClienteRel[]; agencias: string[]; agLabel: (c: ClienteRel) => string;
  ocultosCli: Set<string>; ocultasAg: Set<string>; onMudou: () => Promise<void> | void;
}) {
  const [aba, setAba] = useState<"clientes" | "agencias">("clientes");
  const [ag, setAg] = useState("Todas");
  const [q, setQ] = useState("");
  const [marc, setMarc] = useState<Set<string>>(new Set());
  const lista = clientes.filter((c) => (ag === "Todas" || agLabel(c) === ag) && c.nome.toLowerCase().includes(q.toLowerCase()));
  const todos = lista.length > 0 && lista.every((c) => marc.has(c.id));

  const falha = (e: unknown) => toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");
  const aplicar = async (ocultar: boolean) => {
    try {
      await Promise.all([...marc].map((id) => definirOculto("cliente", id, ocultar)));
      setMarc(new Set());
      await onMudou();
    } catch (e) { falha(e); }
  };
  const alterna = (id: string) => setMarc((m) => { const n = new Set(m); if (!n.delete(id)) n.add(id); return n; });
  const alternaAg = async (a: string, ocultar: boolean) => {
    try { await definirOculto("agencia", a, ocultar); await onMudou(); } catch (e) { falha(e); }
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>Ocultar clientes e agências</DialogTitle><DialogDescription>Ocultos não aparecem na aba e não contam para gerar os relatórios.</DialogDescription></DialogHeader>
        <Tabs value={aba} onValueChange={(v) => setAba(v as typeof aba)}>
          <TabsList><TabsTrigger value="clientes">Clientes</TabsTrigger><TabsTrigger value="agencias">Agências</TabsTrigger></TabsList>
        </Tabs>
        {aba === "clientes" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <select className="h-9 rounded-md border border-input bg-background px-2.5 text-sm" value={ag} onChange={(e) => setAg(e.target.value)} aria-label="Agência"><option>Todas</option>{agencias.map((a) => <option key={a}>{a}</option>)}</select>
              <div className="relative min-w-40 flex-1"><Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar cliente" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Checkbox checked={todos} onCheckedChange={(c) => setMarc(c ? new Set(lista.map((x) => x.id)) : new Set())} aria-label="Selecionar todos" />
              <span className="text-sm text-muted-foreground">{marc.size} selecionado(s)</span>
              <div className="ml-auto flex gap-1.5"><Button size="sm" disabled={!marc.size} onClick={() => aplicar(true)}><EyeOff className="mr-1.5 h-4 w-4" />Ocultar</Button><Button size="sm" variant="outline" disabled={!marc.size} onClick={() => aplicar(false)}>Reexibir</Button></div>
            </div>
            <ul className="max-h-72 divide-y overflow-auto rounded-lg border">
              {lista.map((c) => (
                <li key={c.id}><label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50"><Checkbox checked={marc.has(c.id)} onCheckedChange={() => alterna(c.id)} /><span className="flex-1 truncate text-sm">{c.nome}</span><span className="text-xs text-muted-foreground">{agLabel(c)}</span>{ocultosCli.has(c.id) || ocultasAg.has(agLabel(c)) ? <Badge variant="secondary">Oculto</Badge> : <span className="w-14" />}</label></li>
              ))}
              {lista.length === 0 && <li className="p-3 text-sm text-muted-foreground">Nenhum cliente.</li>}
            </ul>
          </div>
        ) : (
          <ul className="divide-y rounded-lg border">
            {agencias.map((a) => (
              <li key={a} className="flex items-center gap-3 px-3 py-2.5"><span className="flex-1 text-sm">{a}</span><span className="text-xs text-muted-foreground">{clientes.filter((c) => agLabel(c) === a).length} cliente(s)</span><Switch checked={!ocultasAg.has(a)} onCheckedChange={(v) => alternaAg(a, !v)} aria-label={`Mostrar ${a}`} /></li>
            ))}
          </ul>
        )}
        <DialogFooter><Button onClick={onFechar}>Concluir</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
