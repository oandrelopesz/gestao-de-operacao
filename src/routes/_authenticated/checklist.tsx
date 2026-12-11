import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ListChecks, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChecklistCliente } from "@/components/checklist/ChecklistCliente";
import { TemplatesChecklist } from "@/components/checklist/TemplatesChecklist";
import { PassosPadrao } from "@/components/checklist/PassosPadrao";
import { BotaoSincronizarGrupos } from "@/components/relatorios/DestinoEnvio";
import { useAgencias } from "@/lib/agencias";
import { percentualConclusao } from "@/lib/checklist";
import {
  clientesEmOnboarding, diasRestantes, excluirChecklist, listarChecklists, listarPassosPadrao, listarTemplates,
  type ChecklistSalvo, type ClienteOnboarding, type PassoPadrao, type TemplateChecklist,
} from "@/lib/checklistApi";

type Aba = "onboarding" | "enviados" | "templates" | "padroes";

// Checklist de próximos passos dos clientes em onboarding. ?aba=enviados|templates|padroes e ?cliente=<id> abre o editor.
export const Route = createFileRoute("/_authenticated/checklist")({
  validateSearch: (s: Record<string, unknown>): { aba?: "enviados" | "templates" | "padroes"; cliente?: string } => ({
    ...(s.aba === "enviados" || s.aba === "templates" || s.aba === "padroes" ? { aba: s.aba } : {}),
    ...(typeof s.cliente === "string" && s.cliente ? { cliente: s.cliente } : {}),
  }),
  component: ChecklistPage,
});

const progresso = (c: ChecklistSalvo) => {
  const preenchidos = c.passos.filter((p) => p.texto.trim());
  return `${preenchidos.filter((p) => p.concluido).length} de ${preenchidos.length} concluídos`;
};
const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

function ChecklistPage() {
  const { aba, cliente } = Route.useSearch();
  const navigate = useNavigate();
  const { label } = useAgencias();
  const [clientes, setClientes] = useState<ClienteOnboarding[]>([]);
  const [checklists, setChecklists] = useState<ChecklistSalvo[]>([]);
  const [templates, setTemplates] = useState<TemplateChecklist[]>([]);
  const [padroes, setPadroes] = useState<PassoPadrao[]>([]);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    try {
      const [c, k, m, p] = await Promise.all([clientesEmOnboarding(), listarChecklists(), listarTemplates(), listarPassosPadrao()]);
      setClientes(c); setChecklists(k); setTemplates(m); setPadroes(p);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro ao carregar"); }
    finally { setCarregando(false); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const porCliente = useMemo(() => new Map(checklists.map((c) => [c.cliente_id, c])), [checklists]);
  const abaAtual: Aba = aba ?? "onboarding";
  const ir = (a: Aba, clienteId?: string) =>
    navigate({ to: "/checklist", search: { ...(a !== "onboarding" ? { aba: a } : {}), ...(clienteId ? { cliente: clienteId } : {}) } });

  // Cliente aberto: da lista de onboarding ou de um checklist salvo (cliente que já saiu do onboarding ainda pode ser atualizado)
  const salvo = cliente ? porCliente.get(cliente) ?? null : null;
  const aberto: ClienteOnboarding | null = cliente
    ? clientes.find((c) => c.id === cliente) ?? (salvo?.cliente ? { id: cliente, nome: salvo.cliente.nome, agencia: salvo.cliente.agencia } : null)
    : null;

  // Excluir pede um segundo clique (mesmo padrão de templates e passos padrão).
  const [apagando, setApagando] = useState<string | null>(null);
  const apagar = async (c: ChecklistSalvo) => {
    if (apagando !== c.id) { setApagando(c.id); return; }
    setApagando(null);
    try { await excluirChecklist(c.id); toast.success("Checklist excluído"); void carregar(); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <span className="mt-0.5 hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:flex"><ListChecks size={20} /></span>
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="text-2xl font-bold tracking-tight">Checklist de próximos passos</h1>
          <p className="text-sm text-muted-foreground">Para clientes em onboarding: monta, copia ou envia no grupo e atualiza depois</p>
        </div>
        <BotaoSincronizarGrupos />
      </div>

      {cliente && !aberto && (
        <p className="text-sm text-muted-foreground" role="status">
          {carregando ? "Carregando o cliente..." : "Este cliente não está em onboarding e não tem checklist salvo."}
        </p>
      )}
      {aberto ? (
        <ChecklistCliente key={aberto.id} cliente={aberto} salvo={salvo} templates={templates} padroes={padroes} onMudou={() => void carregar()} onFechar={() => ir(abaAtual)} />
      ) : (
        <Tabs value={abaAtual} onValueChange={(v) => ir(v as Aba)}>
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="onboarding">Em onboarding{clientes.length ? ` (${clientes.length})` : ""}</TabsTrigger>
            <TabsTrigger value="enviados">Enviados{checklists.length ? ` (${checklists.length})` : ""}</TabsTrigger>
            <TabsTrigger value="templates">Templates</TabsTrigger>
            <TabsTrigger value="padroes">Passos padrão{padroes.length ? ` (${padroes.length})` : ""}</TabsTrigger>
          </TabsList>

          <TabsContent value="onboarding" className="mt-4">
            {!carregando && !clientes.length && <p className="text-sm text-muted-foreground">Nenhum cliente em onboarding. Marque "Em onboarding" no cliente, na aba Clientes Ativos.</p>}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {clientes.map((c) => {
                const k = porCliente.get(c.id);
                return (
                  <button key={c.id} type="button" onClick={() => ir("onboarding", c.id)} className="rounded-xl border p-4 text-left hover:bg-muted/50">
                    <span className="block font-medium">{c.nome}</span>
                    <span className="text-xs text-muted-foreground">{label(c.agencia)} · {k ? `${progresso(k)} · atualizado ${dataCurta(k.atualizado_em)}` : "Sem checklist"}</span>
                    {k && (
                      <span className="mt-2 flex items-center gap-2">
                        <Progress value={percentualConclusao(k.passos)} className="h-2" />
                        <span className="text-xs font-medium tabular-nums">{percentualConclusao(k.passos)}%</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </TabsContent>

          <TabsContent value="enviados" className="mt-4 space-y-2">
            <p className="text-xs text-muted-foreground">Cada checklist some 30 dias depois da última atualização.</p>
            {!carregando && !checklists.length && <p className="text-sm text-muted-foreground">Nenhum checklist salvo.</p>}
            {checklists.map((c) => (
              <Card key={c.id}><CardContent className="flex flex-wrap items-center gap-3 p-3">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => ir("enviados", c.cliente_id)}>
                  <span className="block font-medium">{c.cliente?.nome ?? "Cliente"}</span>
                  <span className="text-xs text-muted-foreground">
                    {progresso(c)} · {c.enviado_em ? `enviado ${dataCurta(c.enviado_em)}` : "não enviado"} · sai em {diasRestantes(c.atualizado_em)} dias
                  </span>
                </button>
                {apagando === c.id
                  ? <Button variant="destructive" size="sm" onClick={() => void apagar(c)} onBlur={() => setApagando(null)} autoFocus>Confirmar exclusão</Button>
                  : <Button variant="ghost" size="icon" aria-label="Excluir checklist" onClick={() => void apagar(c)}><Trash2 className="h-4 w-4" /></Button>}
              </CardContent></Card>
            ))}
          </TabsContent>

          <TabsContent value="templates" className="mt-4">
            <TemplatesChecklist templates={templates} padroes={padroes} onMudou={() => void carregar()} />
          </TabsContent>

          <TabsContent value="padroes" className="mt-4">
            <PassosPadrao padroes={padroes} onMudou={() => void carregar()} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
