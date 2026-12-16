import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MensagemBusca } from "@/components/MensagemBusca";
import { useBusca } from "@/lib/useBusca";
import { criarEntrega, listarEntregas, type Entrega } from "@/lib/entregas";
import { CartaoEntrega, type ClienteEntrega } from "./CartaoEntrega";

export function ListaEntregas() {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);

  const entregasQ = useQuery({ queryKey: ["entregas"], queryFn: listarEntregas, refetchInterval: 30_000 });
  const clientesQ = useQuery({
    queryKey: ["entregas-clientes"],
    queryFn: async (): Promise<ClienteEntrega[]> => {
      const { data, error } = await supabase.from("clientes").select("id, nome, agencia").eq("arquivado", false).order("nome");
      if (error) throw new Error(error.message);
      return (data ?? []) as ClienteEntrega[];
    },
  });
  const clientes = useMemo(() => clientesQ.data ?? [], [clientesQ.data]);
  const nomes = useMemo(() => new Map(clientes.map((c) => [c.id, c.nome])), [clientes]);
  const entregas = useMemo(() => entregasQ.data ?? [], [entregasQ.data]);
  const resultado = useBusca(entregas, busca, (e) => [e.titulo, e.cliente_id ? nomes.get(e.cliente_id) ?? "" : ""], { deps: [nomes] });

  const onMudou = () => qc.invalidateQueries({ queryKey: ["entregas"] });
  const nova = async () => {
    setCriando(true);
    try {
      const id = await criarEntrega("", null);
      await onMudou();
      setAberta(id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível criar a entrega.");
    } finally {
      setCriando(false);
    }
  };

  const secao = (titulo: string, lista: Entrega[]) => (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{titulo} ({lista.length})</h2>
      {lista.length === 0 ? <p className="text-sm text-muted-foreground">Nada pendente.</p> : (
        <div className="space-y-3">
          {lista.map((e) => (
            <CartaoEntrega key={e.id} entrega={e} clientes={clientes} aberta={aberta === e.id}
              onAbrir={() => setAberta(aberta === e.id ? null : e.id)} onMudou={onMudou} />
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9 max-lg:h-10" placeholder="Buscar entrega ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <Button onClick={nova} disabled={criando} className="max-lg:h-10 max-lg:w-full">
          {criando ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Nova entrega
        </Button>
      </div>
      <MensagemBusca resultado={resultado} />
      {entregasQ.error && <p className="text-sm text-destructive">{(entregasQ.error as Error).message}</p>}
      {entregasQ.isLoading ? <Loader2 className="animate-spin text-muted-foreground" /> : (
        <>
          {secao("Para clientes", resultado.itens.filter((e) => e.cliente_id))}
          {secao("Pessoais", resultado.itens.filter((e) => !e.cliente_id))}
        </>
      )}
    </div>
  );
}
