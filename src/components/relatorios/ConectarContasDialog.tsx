import { useMemo, useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { REDES } from "@/lib/relatoriosCalculo";
import { agenciaBadgeStyle, useAgencias } from "@/lib/agencias";
import type { ClienteRel, ContaRel } from "@/lib/relatoriosApi";
import { cn } from "@/lib/utils";
import { Logo } from "./Logo";

/* Lista de clientes para conectar contas em sequência: clicar abre as plataformas do cliente (ConfigCliente) e a setinha de lá volta para cá. */
export function ConectarContasDialog({ aberto, onFechar, clientes, contas, agencias, agLabel, onEscolher }: {
  aberto: boolean; onFechar: () => void; clientes: ClienteRel[]; contas: ContaRel[]; agencias: string[];
  agLabel: (c: ClienteRel) => string; onEscolher: (c: ClienteRel) => void;
}) {
  const { meta } = useAgencias();
  const [agencia, setAgencia] = useState("Todas");
  const [busca, setBusca] = useState("");
  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const pos = (c: ClienteRel) => { const i = agencias.indexOf(agLabel(c)); return i < 0 ? 999 : i; };
    return clientes
      .filter((c) => (agencia === "Todas" || agLabel(c) === agencia) && c.nome.toLowerCase().includes(q))
      .sort((a, b) => pos(a) - pos(b) || a.nome.localeCompare(b.nome));
  }, [clientes, agencia, busca, agencias, agLabel]);
  const redesDe = (id: string) => REDES.filter((r) => contas.some((x) => x.cliente_id === id && x.plataforma === r));
  const comConta = lista.filter((c) => redesDe(c.id).length > 0).length;

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="flex max-h-[90vh] max-w-xl flex-col">
        <DialogHeader>
          <DialogTitle>Conectar contas</DialogTitle>
          <DialogDescription>Escolha um cliente, ligue as contas e salve. A setinha traz você de volta para esta lista.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1">
          {["Todas", ...agencias].map((a) => (
            <button key={a} type="button" onClick={() => setAgencia(a)} className={cn("rounded-full border px-3 py-1 text-sm", agencia === a ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{a}</button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar cliente" aria-label="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <p className="text-xs text-muted-foreground">{comConta} de {lista.length} com conta ligada</p>
        <div className="min-h-0 flex-1 divide-y overflow-y-auto rounded-lg border">
          {lista.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nenhum cliente.</p>}
          {lista.map((c) => {
            const redes = redesDe(c.id);
            return (
              <button key={c.id} type="button" onClick={() => onEscolher(c)}
                style={{ borderLeft: `4px solid ${meta(c.agencia)?.hex ?? "transparent"}` }}
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/50">
                <div className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.nome}</span>
                  <span className="mt-0.5 inline-block rounded border px-1.5 text-[10px]" style={agenciaBadgeStyle(meta(c.agencia)?.hex)}>{agLabel(c)}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {redes.length ? redes.map((r) => <Logo key={r} rede={r} size={20} />) : <span className="text-xs text-muted-foreground">sem conta</span>}
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
