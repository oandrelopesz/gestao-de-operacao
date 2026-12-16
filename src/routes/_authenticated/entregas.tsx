import { createFileRoute } from "@tanstack/react-router";
import { PackageCheck } from "lucide-react";
import { ListaEntregas } from "@/components/entregas/ListaEntregas";

// Entregas pendentes: escada de passos (texto, áudio, arquivo) para enviar a um cliente depois, ou transferir entre aparelhos. Tudo temporário.
export const Route = createFileRoute("/_authenticated/entregas")({ component: EntregasPage });

function EntregasPage() {
  return (
    <div className="p-4 md:p-6 space-y-4">
      <h1 className="text-2xl font-bold flex items-center gap-2"><PackageCheck size={24} /> Entregas pendentes</h1>
      <ListaEntregas />
    </div>
  );
}
