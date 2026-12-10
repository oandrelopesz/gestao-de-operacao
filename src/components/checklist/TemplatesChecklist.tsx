import { useState } from "react";
import { toast } from "sonner";
import { Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EditorPassos } from "@/components/checklist/EditorPassos";
import { paraTemplate, passosDeTemplate, type Passo } from "@/lib/checklist";
import { excluirTemplate, salvarTemplate, type PassoPadrao, type TemplateChecklist } from "@/lib/checklistApi";
import { cn } from "@/lib/utils";

/* Templates do checklist: lista à esquerda, edição à direita. Excluir pede o segundo clique. */
export function TemplatesChecklist({ templates, padroes, onMudou }: { templates: TemplateChecklist[]; padroes: PassoPadrao[]; onMudou: () => void }) {
  const [id, setId] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [passos, setPassos] = useState<Passo[]>([]);
  const [aberto, setAberto] = useState(false);
  const [excluir, setExcluir] = useState(false);

  const abrir = (m: TemplateChecklist | null) => {
    setId(m?.id ?? null); setNome(m?.nome ?? ""); setPassos(m ? passosDeTemplate(m.passos) : []); setAberto(true); setExcluir(false);
  };
  const salvar = async () => {
    if (!nome.trim()) { toast.error("Dê um nome ao template."); return; }
    try { await salvarTemplate({ id: id ?? undefined, nome, passos: paraTemplate(passos.filter((p) => p.texto.trim())) }); toast.success("Template salvo"); onMudou(); setAberto(false); }
    catch (e) { toast.error(/duplicate|unique/i.test(String((e as Error).message)) ? "Já existe um template com esse nome." : (e as Error).message); }
  };
  const apagar = async () => {
    if (!id) return;
    if (!excluir) { setExcluir(true); return; }
    try { await excluirTemplate(id); toast.success("Template excluído"); onMudou(); setAberto(false); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="grid gap-4 md:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="space-y-2">
        <Button variant="outline" className="w-full gap-1" onClick={() => abrir(null)}><Plus className="h-4 w-4" />Novo template</Button>
        {templates.map((m) => (
          <button key={m.id} type="button" onClick={() => abrir(m)}
            className={cn("w-full rounded-lg border px-3 py-2 text-left text-sm hover:bg-muted/50", aberto && id === m.id && "border-primary bg-primary/5")}>
            <span className="block font-medium">{m.nome}</span>
            <span className="text-xs text-muted-foreground">{m.passos.length} passos</span>
          </button>
        ))}
      </div>
      {aberto ? (
        <Card><CardContent className="space-y-4 p-4">
          <Input placeholder="Nome do template (ex.: Meta + Google)" value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Nome do template" />
          <EditorPassos modo="template" titulo="Nossa parte" parte="nossa" passos={passos} onMudar={setPassos} padroes={padroes} onPadroesMudou={onMudou} />
          <EditorPassos modo="template" titulo="Parte do cliente" parte="cliente" passos={passos} onMudar={setPassos} padroes={padroes} onPadroesMudou={onMudou} />
          <div className="flex flex-wrap gap-2">
            <Button className="gap-1" onClick={() => void salvar()}><Save className="h-4 w-4" />Salvar template</Button>
            {id && <Button variant={excluir ? "destructive" : "ghost"} className="gap-1" onClick={() => void apagar()}><Trash2 className="h-4 w-4" />{excluir ? "Confirmar exclusão" : "Excluir"}</Button>}
          </div>
        </CardContent></Card>
      ) : <p className="text-sm text-muted-foreground">Escolha um template para editar ou crie um novo.</p>}
    </div>
  );
}
