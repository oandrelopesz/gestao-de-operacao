import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Clock, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ClienteSelect, type ClienteSelectCliente } from "@/components/ClienteSelect";
import { ValidadeEscolha } from "@/components/ValidadeEscolha";
import { apagarEntrega, atualizarEntrega, cancelarAgendados, prolongar, type Entrega } from "@/lib/entregas";
import { diasRestantes, estadoDaEntrega, type EstadoEntrega } from "@/lib/entregasRegras";
import { AdicionarPasso } from "./AdicionarPasso";
import { Escada } from "./Escada";
import { EnviarEntrega } from "./EnviarEntrega";
import { cn } from "@/lib/utils";

export type ClienteEntrega = ClienteSelectCliente;

const SELO: Record<EstadoEntrega, { texto: string; classe: string }> = {
  pessoal: { texto: "Pessoal", classe: "bg-muted text-muted-foreground" },
  rascunho: { texto: "Rascunho", classe: "bg-muted text-foreground" },
  agendada: { texto: "Agendada", classe: "bg-blue-500/15 text-blue-600 dark:text-blue-400" },
  com_falha: { texto: "Com falha", classe: "bg-destructive/15 text-destructive" },
};

interface Props {
  entrega: Entrega;
  clientes: ClienteEntrega[];
  aberta: boolean;
  onAbrir: () => void;
  onMudou: () => void;
  /** Escada, adicionar passo e envio entram aqui (só com o cartão aberto). */
  children?: ReactNode;
}

export function CartaoEntrega({ entrega: e, clientes, aberta, onAbrir, onMudou, children }: Props) {
  const [titulo, setTitulo] = useState(e.titulo);
  const [apagando, setApagando] = useState(false);
  const selo = SELO[estadoDaEntrega(e.cliente_id, e.passos)];
  const dias = diasRestantes(e.expira_em);

  const tentar = async (fn: () => Promise<unknown>) => {
    try { await fn(); onMudou(); } catch (err) { toast.error(err instanceof Error ? err.message : "Algo deu errado."); }
  };

  return (
    <Card className="p-3 md:p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" className="shrink-0 max-lg:h-10 max-lg:w-10" onClick={onAbrir} aria-label={aberta ? "Recolher" : "Abrir"}>
          {aberta ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
        </Button>
        <Input
          value={titulo} placeholder="Título da entrega" className="min-w-0 flex-1 max-lg:h-10"
          onChange={(ev) => setTitulo(ev.target.value)}
          onBlur={() => { if (titulo !== e.titulo) void tentar(() => atualizarEntrega(e.id, { titulo })); }}
        />
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", selo.classe)}>{selo.texto}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <ClienteSelect clientes={clientes} value={e.cliente_id} opcaoVazia="Sem cliente (pessoal)" placeholder="Sem cliente (pessoal)"
            className="max-lg:h-10" onChange={(id) => void tentar(async () => { await cancelarAgendados(e); await atualizarEntrega(e.id, { cliente_id: id }); })} />
        </div>
        <span className="text-xs text-muted-foreground">{e.passos.length} {e.passos.length === 1 ? "passo" : "passos"}</span>
        <ValidadeEscolha onAplicar={(d: number) => prolongar(e.id, d).then(onMudou)}>
          <Button variant="outline" size="sm" className="max-lg:h-10"><Clock size={14} /> vence em {dias} {dias === 1 ? "dia" : "dias"}</Button>
        </ValidadeEscolha>
        {apagando ? (
          <div className="flex items-center gap-2">
            <Button variant="destructive" size="sm" className="max-lg:h-10" onClick={() => void tentar(() => apagarEntrega(e))}>Apagar de vez</Button>
            <Button variant="ghost" size="sm" className="max-lg:h-10" onClick={() => setApagando(false)}>Cancelar</Button>
          </div>
        ) : (
          <Button variant="ghost" size="icon" className="max-lg:h-10 max-lg:w-10" aria-label="Apagar entrega" onClick={() => setApagando(true)}><Trash2 size={16} /></Button>
        )}
      </div>

      {aberta && (
        <AdicionarPasso entrega={e} onMudou={onMudou}>
          <Escada entrega={e} onMudou={onMudou} />
        </AdicionarPasso>
      )}
      {aberta && <EnviarEntrega entrega={e} onMudou={onMudou} />}
      {aberta && children}
    </Card>
  );
}
