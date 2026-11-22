import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BellRing, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import {
  descreverRecorrencia,
  validarLembrete,
  type FormLembrete,
  type Lembrete,
  type TipoLembrete,
} from "@/lib/lembretes";
import {
  definirAtivo,
  excluirLembrete,
  listarLembretes,
  salvarLembrete,
} from "@/lib/lembretesApi";

export const Route = createFileRoute("/_authenticated/lembretes")({
  component: LembretesPage,
});

const TIPOS: { id: TipoLembrete; label: string }[] = [
  { id: "diario", label: "Todo dia" },
  { id: "semanal", label: "Dias da semana" },
  { id: "dia_sim_dia_nao", label: "Dia sim, dia não" },
  { id: "mensal", label: "Todo mês" },
  { id: "pontual", label: "Uma vez" },
];
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const hojeBr = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

const novoForm = (): FormLembrete => ({
  titulo: "",
  descricao: "",
  tipo: "diario",
  horarios: ["08:00"],
  dias_semana: [1, 2, 3, 4, 5],
  dia_mes: Number(hojeBr().slice(8, 10)),
  data_inicio: hojeBr(),
});

const formDe = (l: Lembrete): FormLembrete => ({
  titulo: l.titulo,
  descricao: l.descricao ?? "",
  tipo: l.tipo,
  horarios: [...l.horarios],
  dias_semana: [...l.dias_semana],
  dia_mes: l.dia_mes,
  data_inicio: l.data_inicio,
});

function LembretesPage() {
  const [lista, setLista] = useState<Lembrete[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [form, setForm] = useState<FormLembrete | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [excluirId, setExcluirId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setLista(await listarLembretes());
      setErro(null);
    } catch (e: any) {
      setErro(e?.message ?? "Não consegui carregar os lembretes.");
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const ordenada = useMemo(
    () => [...(lista ?? [])].sort((a, b) => Number(b.ativo) - Number(a.ativo)),
    [lista],
  );

  const abrirNovo = () => {
    setEditandoId(null);
    setForm(novoForm());
  };
  const abrirEdicao = (l: Lembrete) => {
    setEditandoId(l.id);
    setForm(formDe(l));
  };

  const salvar = async () => {
    if (!form) return;
    const problema = validarLembrete(form);
    if (problema) {
      toast.error(problema);
      return;
    }
    setSalvando(true);
    try {
      await salvarLembrete(form, editandoId ?? undefined);
      toast.success(editandoId ? "Lembrete atualizado" : "Lembrete criado");
      setForm(null);
      await carregar();
    } catch {
      toast.error("Não consegui salvar o lembrete. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  };

  const alternar = async (l: Lembrete, ativo: boolean) => {
    try {
      await definirAtivo(l.id, ativo);
      await carregar();
    } catch {
      toast.error("Não consegui alterar o lembrete.");
    }
  };

  const excluir = async () => {
    if (!excluirId) return;
    try {
      await excluirLembrete(excluirId);
      toast.success("Lembrete excluído");
      await carregar();
    } catch {
      toast.error("Não consegui excluir o lembrete.");
    } finally {
      setExcluirId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="hidden h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary sm:flex">
            <BellRing size={20} />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Lembretes</h1>
            <p className="text-sm text-muted-foreground">
              No horário, um aviso trava o sistema até você confirmar que viu.
            </p>
          </div>
        </div>
        <Button onClick={abrirNovo}>
          <Plus size={16} className="mr-1.5" /> Novo lembrete
        </Button>
      </div>

      {erro && (
        <Card className="border-destructive/40">
          <CardContent className="flex items-center justify-between gap-3 p-4 text-sm text-destructive">
            <span>{erro}</span>
            <Button variant="outline" size="sm" onClick={() => void carregar()}>Tentar de novo</Button>
          </CardContent>
        </Card>
      )}

      {lista === null && !erro ? (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : ordenada.length === 0 ? (
        <div className="flex flex-col items-center justify-center space-y-3 py-20 text-center">
          <div className="rounded-full bg-muted p-4"><BellRing size={32} className="text-muted-foreground" /></div>
          <h3 className="text-lg font-medium">Nenhum lembrete ainda.</h3>
          <p className="text-sm text-muted-foreground">Crie um para o remédio, a conta ou a reunião que não pode passar.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {ordenada.map((l) => (
            <Card key={l.id} className={cn(!l.ativo && "opacity-60")}>
              <CardContent className="flex items-start gap-4 p-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{l.titulo}</p>
                    {!l.ativo && <Badge variant="secondary">Pausado</Badge>}
                  </div>
                  {l.descricao && <p className="whitespace-pre-line text-sm text-muted-foreground">{l.descricao}</p>}
                  <p className="text-xs text-muted-foreground">{descreverRecorrencia(l)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Switch checked={l.ativo} onCheckedChange={(v) => void alternar(l, v)} aria-label="Ativo" />
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => abrirEdicao(l)} title="Editar">
                    <Pencil size={15} />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setExcluirId(l.id)} title="Excluir">
                    <Trash2 size={15} />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={form !== null} onOpenChange={(v) => { if (!v) setForm(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editandoId ? "Editar lembrete" : "Novo lembrete"}</DialogTitle>
            <DialogDescription>Escolha quando ele deve aparecer.</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="lembrete-titulo">Título</Label>
                <Input id="lembrete-titulo" value={form.titulo} maxLength={120} onChange={(e) => setForm({ ...form, titulo: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lembrete-descricao">Descrição (opcional)</Label>
                <Textarea id="lembrete-descricao" rows={3} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} />
              </div>

              <div className="space-y-1.5">
                <Label>Repetição</Label>
                <div className="flex flex-wrap gap-1.5">
                  {TIPOS.map((t) => (
                    <Button
                      key={t.id}
                      type="button"
                      size="sm"
                      variant={form.tipo === t.id ? "default" : "outline"}
                      onClick={() => setForm({ ...form, tipo: t.id, horarios: t.id === "pontual" ? form.horarios.slice(0, 1) : form.horarios })}
                    >
                      {t.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>{form.tipo === "pontual" ? "Horário" : "Horários"}</Label>
                <div className="flex flex-wrap items-center gap-2">
                  {form.horarios.map((h, i) => (
                    <div key={i} className="flex items-center gap-1">
                      <Input
                        type="time"
                        className="h-9 w-[120px]"
                        aria-label={`Horário ${i + 1}`}
                        value={h}
                        onChange={(e) => setForm({ ...form, horarios: form.horarios.map((x, j) => (j === i ? e.target.value : x)) })}
                      />
                      {form.tipo !== "pontual" && form.horarios.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label="Remover horário"
                          onClick={() => setForm({ ...form, horarios: form.horarios.filter((_, j) => j !== i) })}
                        >
                          <X size={14} />
                        </Button>
                      )}
                    </div>
                  ))}
                  {form.tipo !== "pontual" && (
                    <Button type="button" variant="outline" size="sm" onClick={() => setForm({ ...form, horarios: [...form.horarios, "12:00"] })}>
                      <Plus size={14} className="mr-1" /> Horário
                    </Button>
                  )}
                </div>
              </div>

              {form.tipo === "semanal" && (
                <div className="space-y-1.5">
                  <Label>Dias da semana</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {DIAS.map((nome, d) => {
                      const on = form.dias_semana.includes(d);
                      return (
                        <Button
                          key={nome}
                          type="button"
                          size="sm"
                          variant={on ? "default" : "outline"}
                          aria-pressed={on}
                          onClick={() =>
                            setForm({ ...form, dias_semana: on ? form.dias_semana.filter((x) => x !== d) : [...form.dias_semana, d] })
                          }
                        >
                          {nome}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}

              {form.tipo === "mensal" && (
                <div className="space-y-1.5">
                  <Label htmlFor="lembrete-dia-mes">Dia do mês</Label>
                  <Input
                    id="lembrete-dia-mes"
                    type="number"
                    min={1}
                    max={31}
                    className="h-9 w-[120px]"
                    value={form.dia_mes ?? ""}
                    onChange={(e) => setForm({ ...form, dia_mes: e.target.value === "" ? null : Number(e.target.value) })}
                  />
                  <p className="text-xs text-muted-foreground">Em meses sem esse dia (ex.: 31), o lembrete não dispara.</p>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="lembrete-data">{form.tipo === "pontual" ? "Data" : "Começa em"}</Label>
                <Input
                  id="lembrete-data"
                  type="date"
                  className="h-9 w-[170px]"
                  value={form.data_inicio}
                  onChange={(e) => setForm({ ...form, data_inicio: e.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)} disabled={salvando}>Cancelar</Button>
            <Button onClick={() => void salvar()} disabled={salvando}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={excluirId !== null} onOpenChange={(v) => { if (!v) setExcluirId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este lembrete?</AlertDialogTitle>
            <AlertDialogDescription>Os avisos que ainda não foram confirmados também somem.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void excluir()} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
