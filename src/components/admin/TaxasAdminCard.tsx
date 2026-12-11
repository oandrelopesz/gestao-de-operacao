import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { atualizarTaxa, excluirTaxa, fetchTaxas, traduzErroTaxa, type TaxaTemplate } from "@/lib/taxasGuardadas";
import type { Metodo } from "@/lib/taxas";

function Linha({ t, onMudou }: { t: TaxaTemplate; onMudou: () => void }) {
  const [nome, setNome] = useState(t.nome);
  const [taxa, setTaxa] = useState(String(t.taxa).replace(".", ","));
  const [metodo, setMetodo] = useState<Metodo>(t.metodo);
  const [apagar, setApagar] = useState(false);
  const valor = Number(taxa.replace(",", "."));
  const mudou = nome.trim() !== t.nome || valor !== t.taxa || metodo !== t.metodo;
  const salvar = async () => {
    if (!nome.trim()) { toast.error("Dê um nome ao template."); return; }
    if (!(valor > 0 && valor < 100)) { toast.error("A taxa precisa ficar entre 0 e 100."); return; }
    try { await atualizarTaxa(t.id, { nome, taxa: valor, metodo }); toast.success("Template atualizado"); onMudou(); }
    catch (e) { toast.error(/duplicate|unique/i.test(String((e as Error).message)) ? "Já existe um template com esse nome." : traduzErroTaxa(e)); }
  };
  const excluir = async () => {
    if (!apagar) { setApagar(true); return; }
    try { await excluirTaxa(t.id); toast.success(`"${t.nome}" excluído`); onMudou(); } catch (e) { toast.error(traduzErroTaxa(e)); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
      <Input className="min-w-[10rem] flex-1" aria-label="Nome do template" value={nome} onChange={(e) => setNome(e.target.value)} />
      <Input className="w-24" inputMode="decimal" aria-label="Taxa em porcentagem" value={taxa} onChange={(e) => setTaxa(e.target.value)} />
      <Select value={metodo} onValueChange={(v) => setMetodo(v as Metodo)}>
        <SelectTrigger className="w-32" aria-label="Método"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="fora">Taxa por fora</SelectItem><SelectItem value="dentro">Taxa por dentro</SelectItem></SelectContent>
      </Select>
      <Button disabled={!mudou} onClick={() => void salvar()}>Salvar</Button>
      {apagar
        ? <Button variant="destructive" onClick={() => void excluir()} onBlur={() => setApagar(false)} autoFocus>Confirmar exclusão</Button>
        : <Button variant="ghost" size="icon" aria-label="Excluir template" onClick={() => void excluir()}><Trash2 className="h-4 w-4" /></Button>}
    </div>
  );
}

/** Modelos de taxa da Calculadora (Admin). Criar continua na aba, pelo botão de salvar o cálculo. */
export function TaxasAdminCard() {
  const [lista, setLista] = useState<TaxaTemplate[] | null>(null);
  const carregar = useCallback(async () => {
    try { setLista(await fetchTaxas()); } catch (e) { toast.error(traduzErroTaxa(e)); setLista([]); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Modelos de taxa</CardTitle>
        <CardDescription>Os modelos que aparecem como botões na Calculadora de taxas. Para criar um novo, calcule na aba e salve o modelo.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {lista === null ? <p className="text-sm text-muted-foreground">Carregando…</p>
          : lista.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum modelo salvo ainda.</p>
          : lista.map((t) => <Linha key={`${t.id}:${t.nome}:${t.taxa}:${t.metodo}`} t={t} onMudou={() => void carregar()} />)}
      </CardContent>
    </Card>
  );
}
