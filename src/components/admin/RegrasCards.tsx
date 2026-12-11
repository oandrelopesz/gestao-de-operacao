import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useConfig } from "@/lib/appConfig";
import { aplicarFaixasNps } from "@/lib/nps";
import { definirTolerancia } from "@/lib/financeiro";
import { FINANCEIRO_PADRAO, NPS_FAIXAS_PADRAO, validarFinanceiro, validarNpsFaixas, type FinanceiroRegras, type NpsFaixas } from "@/lib/regras";

const num = (t: string) => (t.trim() === "" ? NaN : Number(t));

export function NpsFaixasCard() {
  const [salvo, salvar, carregando] = useConfig<NpsFaixas>("nps_faixas", NPS_FAIXAS_PADRAO);
  const [t, setT] = useState({ ancora: "", saudavel: "", em_risco: "" });
  useEffect(() => { setT({ ancora: String(salvo.ancora), saudavel: String(salvo.saudavel), em_risco: String(salvo.em_risco) }); }, [salvo]);
  const gravar = async (f: NpsFaixas) => {
    const erro = validarNpsFaixas(f);
    if (erro) { toast.error(erro); return; }
    try { await salvar(f); aplicarFaixasNps(f); toast.success("Faixas do NPS salvas"); } catch (e) { toast.error((e as Error).message || "Erro ao salvar"); }
  };
  const campo = (k: keyof NpsFaixas, rotulo: string) => (
    <div className="space-y-1">
      <Label htmlFor={`nps-${k}`}>{rotulo}</Label>
      <Input id={`nps-${k}`} inputMode="numeric" className="w-28" value={t[k]} onChange={(e) => setT({ ...t, [k]: e.target.value })} />
    </div>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Faixas de classificação</CardTitle>
        <CardDescription>Nota mínima (de 0 a 50) de cada faixa. Abaixo de "Em risco" o cliente é crítico. Vale na aba NPS, em Clientes e na exportação.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-4">{campo("ancora", "Âncora a partir de")}{campo("saudavel", "Saudável a partir de")}{campo("em_risco", "Em risco a partir de")}</div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={carregando} onClick={() => void gravar({ ancora: num(t.ancora), saudavel: num(t.saudavel), em_risco: num(t.em_risco) })}>Salvar</Button>
          <Button variant="outline" disabled={carregando} onClick={() => void gravar(NPS_FAIXAS_PADRAO)}>Restaurar padrão (40, 30, 20)</Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function FinanceiroRegrasCard() {
  const [salvo, salvar, carregando] = useConfig<FinanceiroRegras>("financeiro_regras", FINANCEIRO_PADRAO);
  const [dias, setDias] = useState("");
  useEffect(() => { setDias(String(salvo.diasTolerancia)); }, [salvo]);
  const gravar = async (r: FinanceiroRegras) => {
    const erro = validarFinanceiro(r);
    if (erro) { toast.error(erro); return; }
    try { await salvar(r); definirTolerancia(r.diasTolerancia); toast.success("Tolerância salva"); } catch (e) { toast.error((e as Error).message || "Erro ao salvar"); }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tolerância do atraso</CardTitle>
        <CardDescription>Dias depois do vencimento em que a parcela ainda aparece como pendente. Passou disso, vira atrasada (Financeiro, Hoje e sino de avisos).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1">
          <Label htmlFor="fin-dias">Dias de tolerância</Label>
          <Input id="fin-dias" inputMode="numeric" className="w-28" value={dias} onChange={(e) => setDias(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={carregando} onClick={() => void gravar({ diasTolerancia: num(dias) })}>Salvar</Button>
          <Button variant="outline" disabled={carregando} onClick={() => void gravar(FINANCEIRO_PADRAO)}>Restaurar padrão (5 dias)</Button>
        </div>
      </CardContent>
    </Card>
  );
}
