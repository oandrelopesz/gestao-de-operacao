// Aba Conteúdo: posts semanais gerados a partir do cofre, do kit da marca e dos moldes de cada cliente, com aprovação.
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Sparkles } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useEstadoF5 } from "@/lib/estadoF5";
import { Clientes } from "@/components/conteudo/Clientes";
import { Semana } from "@/components/conteudo/Semana";
import { fetchClientes, type ClienteConteudo } from "@/lib/conteudo";

export const Route = createFileRoute("/_authenticated/conteudo")({ component: ConteudoPage });

function ConteudoPage() {
  const [clientes, setClientes] = useState<ClienteConteudo[] | null>(null);
  const [aba, setAba] = useEstadoF5("aba", "semana");
  const carregar = () => fetchClientes().then(setClientes).catch((e) => toast.error(e.message));
  useEffect(() => { carregar(); }, []);
  return (
    <div className="space-y-4 p-4 md:p-6">
      <h1 className="flex items-center gap-2 text-2xl font-semibold"><Sparkles className="h-6 w-6" />Conteúdo</h1>
      <Tabs value={aba} onValueChange={setAba}>
        <TabsList>
          <TabsTrigger value="semana">Semana</TabsTrigger>
          <TabsTrigger value="clientes">Clientes</TabsTrigger>
        </TabsList>
        <TabsContent value="semana"><Semana clientes={clientes ?? []} /></TabsContent>
        <TabsContent value="clientes"><Clientes clientes={clientes} recarregar={carregar} /></TabsContent>
      </Tabs>
    </div>
  );
}
