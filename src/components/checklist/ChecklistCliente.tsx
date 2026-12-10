import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, BookmarkPlus, Copy, Loader2, Save, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EditorPassos } from "@/components/checklist/EditorPassos";
import { DestinoEnvio } from "@/components/relatorios/DestinoEnvio";
import { useAgencias } from "@/lib/agencias";
import { montarMensagem, paraTemplate, passosDeTemplate, tituloCliente, tituloEquipe, type Passo } from "@/lib/checklist";
import { salvarChecklist, salvarTemplate, type ChecklistSalvo, type ClienteOnboarding, type PassoPadrao, type TemplateChecklist } from "@/lib/checklistApi";
import { destinoDoCliente, salvarDestino, type DestinoEnvio as Destino } from "@/lib/relatoriosApi";
import { enviarAvulsa } from "@/lib/atendimentoApi";

const erro = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível concluir.");

/* Checklist de um cliente: template ou em branco, passos, prévia do WhatsApp, copiar, salvar e enviar no grupo. */
export function ChecklistCliente({ cliente, salvo, templates, padroes, onMudou, onFechar }: {
  cliente: ClienteOnboarding; salvo: ChecklistSalvo | null; templates: TemplateChecklist[]; padroes: PassoPadrao[]; onMudou: () => void; onFechar: () => void;
}) {
  const { label } = useAgencias();
  const [aguia, setAguia] = useState(salvo?.aguia ?? true);
  // null = automático: recalcula quando as agências terminam de carregar (antes disso label() devolve o id cru, "effect")
  const [tNossaDigitado, setTNossa] = useState<string | null>(salvo?.titulo_nossa ?? null);
  const tNossa = tNossaDigitado ?? tituloEquipe(cliente.agencia, label(cliente.agencia));
  const [tCliente, setTCliente] = useState(salvo?.titulo_cliente ?? tituloCliente(cliente.nome));
  const [passos, setPassos] = useState<Passo[]>(salvo?.passos ?? []);
  const [destino, setDestino] = useState<Destino | null>(null);
  const [trocarDestino, setTrocarDestino] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => { destinoDoCliente(cliente.id).then(setDestino).catch(() => setDestino(null)); }, [cliente.id]);

  const texto = useMemo(() => montarMensagem({ cliente: cliente.nome, aguia, tituloNossa: tNossa, tituloCliente: tCliente, passos }),
    [cliente.nome, aguia, tNossa, tCliente, passos]);
  const temPasso = passos.some((p) => p.texto.trim());

  const gravar = (enviadoEm: string | null) => salvarChecklist({
    cliente_id: cliente.id, aguia, titulo_nossa: tNossa, titulo_cliente: tCliente, passos, enviado_em: enviadoEm,
  });

  /* Trocar de template apaga os passos digitados: com passos preenchidos, pede confirmação antes. */
  const [trocaPendente, setTrocaPendente] = useState<string | null>(null);
  const [chaveTemplate, setChaveTemplate] = useState(0);
  const trocarPassos = (id: string) => {
    const m = templates.find((x) => x.id === id);
    setPassos(m ? passosDeTemplate(m.passos) : []);
    setTrocaPendente(null);
  };
  const aplicarTemplate = (id: string) => {
    setChaveTemplate((k) => k + 1); // volta o seletor ao vazio, para o mesmo template poder ser escolhido de novo
    if (temPasso) setTrocaPendente(id); else trocarPassos(id);
  };

  /* Checklist montado do zero vira template: guarda os passos e os links ligados, sem datas nem concluídos. */
  const [nomeTemplate, setNomeTemplate] = useState<string | null>(null);
  const guardarTemplate = async () => {
    const nome = (nomeTemplate ?? "").trim();
    if (!nome) { toast.error("Dê um nome ao template."); return; }
    if (templates.some((m) => m.nome.trim().toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"))) { toast.error("Já existe um template com esse nome."); return; }
    setOcupado(true);
    try {
      await salvarTemplate({ nome, passos: paraTemplate(passos.filter((p) => p.texto.trim())) });
      toast.success(`Template "${nome}" salvo`); setNomeTemplate(null); onMudou();
    } catch (e) { toast.error(erro(e)); } finally { setOcupado(false); }
  };

  // Texto ou grupo mudou depois do primeiro clique em Enviar: exige confirmar de novo.
  useEffect(() => { setConfirmar(false); }, [texto, destino]);

  const salvar = async () => {
    setOcupado(true);
    try { await gravar(salvo?.enviado_em ?? null); toast.success("Checklist salvo"); onMudou(); }
    catch (e) { toast.error(erro(e)); } finally { setOcupado(false); }
  };

  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); } catch { toast.error("Não consegui copiar. Selecione o texto da prévia."); return; }
    try { await gravar(salvo?.enviado_em ?? null); onMudou(); toast.success("Copiado e salvo"); } catch (e) { toast.error(`Copiado, mas não salvou: ${erro(e)}`); }
  };

  const escolherDestino = async (d: Destino | null) => {
    try { await salvarDestino(cliente.id, d); setDestino(d); setTrocarDestino(false); } catch (e) { toast.error(erro(e)); }
  };

  const enviar = async () => {
    if (!destino) { setTrocarDestino(true); toast.error("Escolha o grupo do cliente primeiro."); return; }
    if (!confirmar) { setConfirmar(true); return; }
    setOcupado(true);
    try {
      const r = await enviarAvulsa([cliente.id], texto, null);
      if (!r.agendadas) throw new Error("O cliente está sem grupo cadastrado.");
      // A mensagem já está na fila: falha ao gravar não pode parecer falha de envio (senão o André reenvia e o grupo recebe em dobro).
      try { await gravar(new Date().toISOString()); onMudou(); toast.success(`Na fila: sai em ${destino.nome} em até 1 minuto.`); }
      catch (e) { toast.error(`Enviado, mas não salvou o checklist (não envie de novo): ${erro(e)}`); }
    } catch (e) { toast.error(erro(e)); } finally { setOcupado(false); setConfirmar(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" className="gap-1" onClick={onFechar}><ArrowLeft className="h-4 w-4" />Voltar</Button>
        <h2 className="text-lg font-semibold">{cliente.nome}</h2>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <Card><CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[12rem] flex-1 space-y-1">
              <Label>Template</Label>
              <Select key={chaveTemplate} onValueChange={aplicarTemplate}>
                <SelectTrigger><SelectValue placeholder={passos.length ? "Trocar os passos por um template" : "Escolha um template"} /></SelectTrigger>
                <SelectContent>
                  {templates.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
                  <SelectItem value="__branco">Em branco</SelectItem>
                </SelectContent>
              </Select>
              {trocaPendente && (
                <div className="flex flex-wrap items-center gap-2 text-sm" role="alert">
                  <span>Isso apaga os passos atuais.</span>
                  <Button size="sm" variant="destructive" onClick={() => trocarPassos(trocaPendente)}>Trocar</Button>
                  <Button size="sm" variant="ghost" onClick={() => setTrocaPendente(null)}>Cancelar</Button>
                </div>
              )}
            </div>
            <Button type="button" variant="outline" className="gap-1" disabled={!temPasso || ocupado} onClick={() => setNomeTemplate(nomeTemplate === null ? "" : null)}>
              <BookmarkPlus className="h-4 w-4" />Salvar como template
            </Button>
            <label className="flex h-10 items-center gap-2 text-sm"><Switch checked={aguia} onCheckedChange={setAguia} />🦅 no título</label>
          </div>
          {nomeTemplate !== null && (
            <div className="flex flex-wrap items-center gap-2">
              <Input className="min-w-[12rem] flex-1" autoFocus placeholder="Nome do template (ex.: Meta e Google)" aria-label="Nome do template" value={nomeTemplate}
                onChange={(e) => setNomeTemplate(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void guardarTemplate(); if (e.key === "Escape") setNomeTemplate(null); }} />
              <Button type="button" disabled={ocupado} onClick={() => void guardarTemplate()}>Salvar template</Button>
              <Button type="button" variant="ghost" onClick={() => setNomeTemplate(null)}>Cancelar</Button>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="t-nossa">Título da nossa parte</Label><Input id="t-nossa" value={tNossa} onChange={(e) => setTNossa(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="t-cliente">Título da parte do cliente</Label><Input id="t-cliente" value={tCliente} onChange={(e) => setTCliente(e.target.value)} /></div>
          </div>
          <EditorPassos titulo={tNossa} parte="nossa" passos={passos} onMudar={setPassos} padroes={padroes} onPadroesMudou={onMudou} />
          <EditorPassos titulo={tCliente} parte="cliente" passos={passos} onMudar={setPassos} padroes={padroes} onPadroesMudou={onMudou} />
        </CardContent></Card>

        <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <Card><CardContent className="space-y-3 p-4">
            <p className="text-sm font-semibold">Prévia do WhatsApp</p>
            <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 font-sans text-sm">{texto}</pre>
            <div className="flex flex-wrap gap-2">
              <Button className="gap-1" onClick={() => void copiar()} disabled={!temPasso || ocupado}><Copy className="h-4 w-4" />Copiar</Button>
              <Button variant="outline" className="gap-1" onClick={() => void salvar()} disabled={ocupado}><Save className="h-4 w-4" />Salvar</Button>
            </div>
          </CardContent></Card>

          <Card><CardContent className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm"><span className="text-muted-foreground">Grupo: </span><span className="font-medium">{destino?.nome ?? "nenhum"}</span></p>
              <Button variant="ghost" size="sm" onClick={() => setTrocarDestino((v) => !v)}>{destino ? "Trocar" : "Escolher"}</Button>
            </div>
            {trocarDestino && <DestinoEnvio valor={destino} onMudar={(d) => void escolherDestino(d)} />}
            <Button className="w-full gap-1" variant={confirmar ? "destructive" : "default"} onClick={() => void enviar()} disabled={ocupado || !temPasso}>
              {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {confirmar ? `Confirmar envio para ${destino?.nome}` : "Enviar no grupo"}
            </Button>
            {salvo?.enviado_em && <p className="text-xs text-muted-foreground">Último envio: {new Date(salvo.enviado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</p>}
          </CardContent></Card>
        </div>
      </div>
    </div>
  );
}
