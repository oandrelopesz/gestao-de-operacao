import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, RefreshCw, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useBusca } from "@/lib/useBusca";
import { listarGruposEnvio, sincronizarGrupos, type DestinoEnvio as Destino, type GrupoEnvio } from "@/lib/relatoriosApi";

/** Número com DDD (aceita máscara) -> id do WhatsApp. 10 ou 11 dígitos ganham o 55 do Brasil. */
export function jidDeContato(texto: string): Destino | null {
  let n = texto.replace(/\D/g, "");
  if (n.length === 10 || n.length === 11) n = "55" + n;
  if (!/^\d{12,13}$/.test(n)) return null;
  return { jid: `${n}@s.whatsapp.net`, nome: `+${n}`, tipo: "contato" };
}

/* "Enviar para": grupo escolhido numa lista com busca (cache da Evolution) ou contato pelo número. Controlado: quem salva é o pai. */
export function DestinoEnvio({ valor, onMudar }: { valor: Destino | null; onMudar: (d: Destino | null) => void }) {
  const [grupos, setGrupos] = useState<GrupoEnvio[]>([]);
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [numero, setNumero] = useState("");

  const carregar = () => listarGruposEnvio().then(setGrupos).catch(() => toast.error("Não foi possível carregar os grupos."));
  useEffect(() => { void carregar(); }, []);

  const resultado = useBusca(grupos, busca, (g) => [g.nome]);

  const contato = jidDeContato(numero);
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Popover open={aberto} onOpenChange={setAberto}>
          <PopoverTrigger asChild>
            <button type="button" className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-background px-3 text-left text-sm hover:bg-muted/50">
              {valor ? (
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{valor.nome}</span><span className="block text-xs text-muted-foreground">{valor.tipo === "grupo" ? "Grupo" : "Contato"}</span></span>
              ) : <span className="flex-1 text-muted-foreground">Escolher grupo ou contato…</span>}
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start" onWheel={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()}>
            <Command shouldFilter={false}>
              <CommandInput placeholder="Buscar pelo nome do grupo" value={busca} onValueChange={setBusca} />
              <CommandList className="max-h-72 overflow-y-auto overscroll-contain">
                <CommandEmpty>{grupos.length ? "Nenhum grupo encontrado." : "Nenhum grupo no cache. Use Atualizar grupos."}</CommandEmpty>
                {valor && <CommandGroup><CommandItem value="__limpar" onSelect={() => { onMudar(null); setAberto(false); }}><X className="mr-2 h-4 w-4" />Tirar o destino</CommandItem></CommandGroup>}
                <CommandGroup>
                  {resultado.itens.slice(0, 80).map((g) => (
                    <CommandItem key={g.jid} value={g.jid} onSelect={() => { onMudar({ jid: g.jid, nome: g.nome, tipo: "grupo" }); setAberto(false); setBusca(""); }}>
                      <Users className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">{g.nome}</span>
                      {g.membros != null && <span className="ml-2 text-xs text-muted-foreground">{g.membros}</span>}
                      {valor?.jid === g.jid && <Check className="ml-2 h-4 w-4" />}
                    </CommandItem>
                  ))}
                </CommandGroup>
                {resultado.itens.length > 80 && <p className="px-3 py-2 text-xs text-muted-foreground">Mostrando 80 de {resultado.itens.length}. Digite para filtrar.</p>}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        <BotaoSincronizarGrupos compacto onPronto={() => void carregar()} />
      </div>
      <div className="flex gap-2">
        <Input placeholder="Ou um contato: (61) 99999-9999" aria-label="Número do contato" inputMode="tel" value={numero} onChange={(e) => setNumero(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && contato) { e.preventDefault(); onMudar(contato); setNumero(""); } }} />
        <Button type="button" variant="outline" disabled={!contato} onClick={() => { if (contato) { onMudar(contato); setNumero(""); } }}>Usar</Button>
      </div>
    </div>
  );
}

/** Relê os grupos do WhatsApp (número Business) e avisa quando acabou. `compacto` = só o ícone. */
export function BotaoSincronizarGrupos({ onPronto, compacto }: { onPronto?: () => void; compacto?: boolean }) {
  const [rodando, setRodando] = useState(false);
  const vivo = useRef(true);
  useEffect(() => () => { vivo.current = false; }, []);
  const sincronizar = async () => {
    setRodando(true);
    const aviso = toast.loading("Sincronizando os grupos do WhatsApp…");
    try {
      await sincronizarGrupos();
      toast.success("Grupos sincronizados.", { id: aviso });
      onPronto?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível sincronizar os grupos.", { id: aviso });
    } finally { if (vivo.current) setRodando(false); }
  };
  const icone = rodando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />;
  return compacto ? (
    <Button type="button" variant="outline" size="icon" className="h-12 w-12 shrink-0" onClick={() => void sincronizar()} disabled={rodando} title="Sincronizar grupos do WhatsApp" aria-label="Sincronizar grupos">{icone}</Button>
  ) : (
    <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => void sincronizar()} disabled={rodando}>{icone}{rodando ? "Sincronizando…" : "Sincronizar grupos"}</Button>
  );
}
