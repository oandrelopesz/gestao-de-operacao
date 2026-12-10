import { useState } from "react";
import { toast } from "sonner";
import { Link2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MensagemBusca } from "@/components/MensagemBusca";
import { useBusca } from "@/lib/useBusca";
import type { Parte } from "@/lib/checklist";
import { excluirPassoPadrao, salvarPassoPadrao, type PassoPadrao } from "@/lib/checklistApi";

const NOMES: Record<Parte, string> = { nossa: "Nossa parte", cliente: "Parte do cliente" };

/* Biblioteca de passos padrão: cadastrar, buscar (tolerante) e excluir (segundo clique confirma). */
export function PassosPadrao({ padroes, onMudou }: { padroes: PassoPadrao[]; onMudou: () => void }) {
  const [busca, setBusca] = useState("");
  const [parte, setParte] = useState<Parte>("nossa");
  const [texto, setTexto] = useState("");
  const [drive, setDrive] = useState(false);
  const [excluir, setExcluir] = useState<string | null>(null);
  const resultado = useBusca(padroes, busca, (p) => [p.texto]);

  const adicionar = async () => {
    try { await salvarPassoPadrao({ parte, texto, drive }); setTexto(""); setDrive(false); toast.success("Passo padrão salvo"); onMudou(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
  };
  const apagar = async (id: string) => {
    if (excluir !== id) { setExcluir(id); return; }
    try { await excluirPassoPadrao(id); toast.success("Passo padrão excluído"); onMudou(); } catch (e) { toast.error((e as Error).message); }
    finally { setExcluir(null); }
  };

  return (
    <div className="space-y-4">
      <Card><CardContent className="flex flex-col gap-2 p-4 md:flex-row md:items-center">
        <Select value={parte} onValueChange={(v) => setParte(v as Parte)}>
          <SelectTrigger className="md:w-44" aria-label="Parte"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="nossa">{NOMES.nossa}</SelectItem><SelectItem value="cliente">{NOMES.cliente}</SelectItem></SelectContent>
        </Select>
        <Input className="flex-1" placeholder="Novo passo padrão" aria-label="Novo passo padrão" value={texto}
          onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void adicionar(); }} />
        <label className="flex h-10 items-center gap-2 text-sm"><Switch checked={drive} onCheckedChange={setDrive} />Link do Drive</label>
        <Button className="gap-1" onClick={() => void adicionar()} disabled={!texto.trim()}><Plus className="h-4 w-4" />Adicionar</Button>
      </CardContent></Card>

      <Input placeholder="Buscar passo padrão" aria-label="Buscar passo padrão" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <MensagemBusca resultado={resultado} />
      {(["nossa", "cliente"] as const).map((pt) => {
        const lista = resultado.itens.filter((p) => p.parte === pt);
        if (!lista.length) return null;
        return (
          <div key={pt} className="space-y-1">
            <p className="text-sm font-semibold">{NOMES[pt]} <span className="font-normal text-muted-foreground">({lista.length})</span></p>
            {lista.map((p) => (
              <div key={p.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <span className="flex-1">{p.texto}</span>
                {p.drive && <Link2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="com link do Drive" />}
                <Button variant={excluir === p.id ? "destructive" : "ghost"} size="sm" className="gap-1" onClick={() => void apagar(p.id)}
                  aria-label={excluir === p.id ? "Confirmar exclusão" : `Excluir ${p.texto}`}>
                  <Trash2 className="h-4 w-4" />{excluir === p.id && "Confirmar"}
                </Button>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
