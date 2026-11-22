import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { atualizarMaterial, criarLink, criarPasta, excluirMateriais } from "@/lib/cursoMateriais";
import { filhosDe, idsDescendentes, podeMover, type Material } from "@/lib/cursoMateriaisArvore";
import { normalizarUrl } from "@/lib/linksTexto";

const RAIZ = "__raiz__";

/** Nova pasta ou edição de pasta existente: nome e link da aula (opcional). */
export function PastaDialog({ aberto, cursoId, materiais, onClose }: {
  aberto: { pasta: Material | null; parentId: string | null } | null; cursoId: string; materiais: Material[]; onClose: () => void;
}) {
  const [nome, setNome] = useState("");
  const [url, setUrl] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (aberto) { setNome(aberto.pasta?.nome ?? ""); setUrl(aberto.pasta?.url ?? ""); } }, [aberto]);

  const salvar = async () => {
    if (!aberto) return;
    if (!nome.trim()) { toast.error("Dê um nome para a pasta."); return; }
    const link = url.trim() ? normalizarUrl(url) : null;
    if (url.trim() && !link) { toast.error("Esse link não parece válido."); return; }
    setSalvando(true);
    try {
      if (aberto.pasta) await atualizarMaterial(aberto.pasta.id, { nome, url: link });
      else await criarPasta(cursoId, aberto.parentId, nome, link, materiais);
      onClose();
    } catch { toast.error("Não consegui salvar a pasta."); } finally { setSalvando(false); }
  };

  return (
    <Dialog open={!!aberto} onOpenChange={(o) => { if (!o && !salvando) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{aberto?.pasta ? "Editar pasta" : "Nova pasta"}</DialogTitle>
          <DialogDescription>Use para módulo ou aula: o nome é você quem escolhe.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="pasta-nome">Nome</Label>
            <Input id="pasta-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Módulo 2 ou Aula 5 - Criativos" autoFocus
              onKeyDown={(e) => { if (e.key === "Enter") void salvar(); }} /></div>
          <div className="space-y-1.5"><Label htmlFor="pasta-url">Link da aula (opcional)</Label>
            <Input id="pasta-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={() => void salvar()} disabled={salvando}>{salvando && <Loader2 size={14} className="animate-spin" />} Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LinkDialog({ aberto, cursoId, materiais, onClose }: {
  aberto: { link: Material | null; parentId: string | null } | null; cursoId: string; materiais: Material[]; onClose: () => void;
}) {
  const [nome, setNome] = useState("");
  const [url, setUrl] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (aberto) { setNome(aberto.link?.nome ?? ""); setUrl(aberto.link?.url ?? ""); } }, [aberto]);

  const salvar = async () => {
    if (!aberto) return;
    if (!url.trim()) { toast.error("Cole o endereço do link."); return; }
    const endereco = normalizarUrl(url);
    if (!endereco) { toast.error("Esse link não parece válido."); return; }
    const nomeFinal = nome.trim() || endereco.replace(/^https?:\/\//, "").slice(0, 60);
    setSalvando(true);
    try {
      if (aberto.link) await atualizarMaterial(aberto.link.id, { nome: nomeFinal, url: endereco });
      else await criarLink(cursoId, aberto.parentId, nomeFinal, endereco, materiais);
      onClose();
    } catch { toast.error("Não consegui salvar o link."); } finally { setSalvando(false); }
  };

  return (
    <Dialog open={!!aberto} onOpenChange={(o) => { if (!o && !salvando) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{aberto?.link ? "Editar link" : "Adicionar link"}</DialogTitle>
          <DialogDescription>Link de pasta do Drive, material complementar, etc. Abre em nova aba.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="link-url">Endereço</Label>
            <Input id="link-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/..." autoFocus /></div>
          <div className="space-y-1.5"><Label htmlFor="link-nome">Nome (opcional)</Label>
            <Input id="link-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Pasta de materiais do módulo 1"
              onKeyDown={(e) => { if (e.key === "Enter") void salvar(); }} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={() => void salvar()} disabled={salvando}>{salvando && <Loader2 size={14} className="animate-spin" />} Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Mover um ou vários itens para outra pasta do curso (ou para o Geral). */
export function MoverDialog({ itens, materiais, onClose }: { itens: Material[] | null; materiais: Material[]; onClose: () => void }) {
  const [destino, setDestino] = useState(RAIZ);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (itens) setDestino(RAIZ); }, [itens]);

  const opcoes = useMemo(() => {
    const lista: { id: string; rotulo: string }[] = [];
    const visitar = (parentId: string | null, nivel: number) => {
      for (const p of filhosDe(materiais, parentId).filter((x) => x.tipo === "pasta")) {
        if (itens?.every((i) => podeMover(materiais, i.id, p.id))) lista.push({ id: p.id, rotulo: `${"— ".repeat(nivel)}${p.nome}` });
        visitar(p.id, nivel + 1);
      }
    };
    visitar(null, 0);
    return lista;
  }, [materiais, itens]);

  const mover = async () => {
    if (!itens) return;
    setSalvando(true);
    try {
      for (const i of itens) await atualizarMaterial(i.id, { parent_id: destino === RAIZ ? null : destino });
      onClose();
    } catch { toast.error("Não consegui mover."); } finally { setSalvando(false); }
  };

  return (
    <Dialog open={!!itens} onOpenChange={(o) => { if (!o && !salvando) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Mover {itens?.length === 1 ? `"${itens[0].nome}"` : `${itens?.length ?? 0} itens`}</DialogTitle>
          <DialogDescription>Escolha a pasta de destino.</DialogDescription>
        </DialogHeader>
        <Select value={destino} onValueChange={(v) => { if (v) setDestino(v); }}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={RAIZ}>Geral (fora das pastas)</SelectItem>
            {opcoes.map((o) => <SelectItem key={o.id} value={o.id}>{o.rotulo}</SelectItem>)}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={() => void mover()} disabled={salvando}>{salvando && <Loader2 size={14} className="animate-spin" />} Mover</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ExcluirDialog({ itens, materiais, onClose }: { itens: Material[] | null; materiais: Material[]; onClose: () => void }) {
  const [apagando, setApagando] = useState(false);
  const total = useMemo(() => {
    const ids = new Set<string>();
    for (const i of itens ?? []) for (const d of idsDescendentes(materiais, i.id)) ids.add(d);
    return ids.size;
  }, [itens, materiais]);

  const apagar = async () => {
    if (!itens) return;
    setApagando(true);
    try { await excluirMateriais(itens.map((i) => i.id), materiais); onClose(); }
    catch { toast.error("Não consegui excluir tudo. Tente de novo."); } finally { setApagando(false); }
  };

  return (
    <Dialog open={!!itens} onOpenChange={(o) => { if (!o && !apagando) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Excluir {itens?.length === 1 ? `"${itens[0].nome}"` : `${itens?.length ?? 0} itens`}?</DialogTitle>
          <DialogDescription>
            {total > (itens?.length ?? 0) ? `Isso apaga também o que está dentro (${total} itens no total). ` : ""}Os arquivos saem do armazenamento e não dá para desfazer.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={apagando}>Cancelar</Button>
          <Button variant="destructive" onClick={() => void apagar()} disabled={apagando}>{apagando && <Loader2 size={14} className="animate-spin" />} Excluir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Renomear um arquivo (só o nome mostrado; o arquivo no armazenamento não muda). */
export function RenomearDialog({ item, onClose }: { item: Material | null; onClose: () => void }) {
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (item) setNome(item.nome); }, [item]);
  const salvar = async () => {
    if (!item || !nome.trim()) return;
    setSalvando(true);
    try { await atualizarMaterial(item.id, { nome }); onClose(); }
    catch { toast.error("Não consegui renomear."); } finally { setSalvando(false); }
  };
  return (
    <Dialog open={!!item} onOpenChange={(o) => { if (!o && !salvando) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Renomear</DialogTitle><DialogDescription>O arquivo continua o mesmo; só o nome na lista muda.</DialogDescription></DialogHeader>
        <Input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus onKeyDown={(e) => { if (e.key === "Enter") void salvar(); }} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={() => void salvar()} disabled={salvando}>{salvando && <Loader2 size={14} className="animate-spin" />} Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
