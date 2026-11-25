import { useEffect, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NOME_REDE } from "@/lib/relatoriosCalculo";
import { importarLinhas, type ContaRel } from "@/lib/relatoriosApi";
import { lerCsvRelatorio, type ResultadoCsv } from "@/lib/relatoriosCsv";

export function ImportarCsvDialog({ aberto, onFechar, rede, conta, ini, fim, onImportado }: {
  aberto: boolean; onFechar: () => void; rede: "meta" | "tiktok"; conta: ContaRel; ini: string; fim: string; onImportado: () => Promise<void> | void;
}) {
  const [texto, setTexto] = useState("");
  const [arquivo, setArquivo] = useState("");
  const [pedePeriodo, setPedePeriodo] = useState(false);
  const [periodo, setPeriodo] = useState<[string, string]>([ini, fim]);
  const [res, setRes] = useState<ResultadoCsv | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setTexto(""); setArquivo(""); setPedePeriodo(false); setRes(null); setErro(""); setPeriodo([ini, fim]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const ler = (t: string, p?: [string, string]) => {
    try { setRes(lerCsvRelatorio(t, rede, p)); setErro(""); }
    catch (e) {
      const m = e instanceof Error ? e.message : "Não foi possível ler o CSV.";
      setRes(null);
      if (/período/i.test(m) && !p) { setPedePeriodo(true); setErro(""); } else setErro(m);
    }
  };

  const escolher = async (f: File | undefined) => {
    if (!f) return;
    const t = await f.text();
    setTexto(t); setArquivo(f.name); setPedePeriodo(false); setRes(null);
    ler(t);
  };

  const importar = async () => {
    if (!res) return;
    setEnviando(true);
    try {
      await importarLinhas(conta.id, res.linhas);
      toast.success(`${res.linhas.length} linhas importadas.`);
      await onImportado();
      onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível importar.");
    } finally { setEnviando(false); }
  };

  const campo = "h-9 rounded-md border border-input bg-background px-2.5 text-sm";
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-auto">
        <DialogHeader>
          <DialogTitle>Importar CSV · {NOME_REDE[rede]}</DialogTitle>
          <DialogDescription>Conta {conta.conta_nome}. Exporte o relatório da plataforma por campanha (de preferência com a coluna de dia) e escolha o arquivo.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="rel-csv" className="block">Arquivo CSV</Label>
            <input id="rel-csv" type="file" accept=".csv,text/csv" className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm" onChange={(e) => escolher(e.target.files?.[0])} />
          </div>
          {pedePeriodo && (
            <div className="space-y-2 rounded-lg border p-2.5">
              <p className="text-sm">Este CSV não tem coluna de dia. Informe o período que ele cobre.</p>
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1"><Label className="block text-xs" htmlFor="rel-csv-de">De</Label><input id="rel-csv-de" type="date" className={campo} value={periodo[0]} onChange={(e) => e.target.value && setPeriodo([e.target.value, periodo[1]])} /></div>
                <div className="space-y-1"><Label className="block text-xs" htmlFor="rel-csv-ate">Até</Label><input id="rel-csv-ate" type="date" className={campo} value={periodo[1]} onChange={(e) => e.target.value && setPeriodo([periodo[0], e.target.value])} /></div>
                <Button size="sm" variant="outline" onClick={() => ler(texto, periodo)}>Ler de novo</Button>
              </div>
            </div>
          )}
          {erro && <p className="text-sm text-red-600 dark:text-red-400">{erro}</p>}
          {res && (
            <div className="space-y-1.5 rounded-lg border p-2.5 text-sm">
              <p className="font-medium">{arquivo}: {res.linhas.length} linhas, {new Set(res.linhas.map((l) => l.campanha)).size} campanhas</p>
              <p><span className="text-muted-foreground">Colunas lidas:</span> {res.lidas.length ? res.lidas.join(", ") : "nenhuma"}</p>
              <p><span className="text-muted-foreground">Colunas ignoradas:</span> {res.ignoradas.length ? res.ignoradas.join(", ") : "nenhuma"}</p>
              {res.linhas.length === 0 && <p className="text-red-600 dark:text-red-400">Nenhuma linha aproveitável neste arquivo.</p>}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>Cancelar</Button>
          <Button onClick={importar} disabled={!res || res.linhas.length === 0 || enviando}><Upload className="mr-1.5 h-4 w-4" />Importar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
