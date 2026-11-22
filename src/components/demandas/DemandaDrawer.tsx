import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Trash2,
  Copy,
  CheckCircle2,
  Clock,
  User,
  Calendar as CalendarIcon,
  CalendarDays,
  ArrowRight,
  Plus,
  Check,
  ChevronDown,
  Repeat,
  History,
  Map as MapIcon,
  Unlink,
  CalendarClock
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger 
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format, formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { COLUNA_AGENDADAS } from "@/lib/agendadas";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ClientePicker } from "@/components/demandas/ClientePicker";
import { useAgencias } from "@/lib/agencias";
import { clientesDaDemanda } from "@/lib/clientesDaDemanda";
import { clientesAoEditarTitulo } from "@/lib/clienteNoTitulo";
import { toast } from "sonner";
import { hojeBrasilia, diasDeAtraso, formatarDataCurta } from "@/lib/entrega";
import { NOMES_DIA } from "@/lib/colunasDias";

/** Parseia "YYYY-MM-DD" como data local, evitando o deslocamento de dia do fuso. */
function parsePrazoLocal(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

interface Demanda {
  id: string;
  titulo: string;
  descricao?: string;
  status: string;
  prioridade: string;
  prazo?: string | null;
  cliente_id: string | null;
  created_at?: string;
  recorrente?: boolean;
  frequencia_tipo?: string;
  frequencia_dias_semana?: string[];
  frequencia_dia_mes?: number;
  frequencia_intervalo_dias?: number;
  ultima_execucao?: string;
  proxima_execucao?: string;
  recorrente_pai_id?: string;
  clientes?: { nome: string; agencia?: string };
  pessoal?: boolean;
  agencia_id?: string | null;
  clientes_extras?: string[] | null;
  processo_passo_id?: string | null;
  roadmap_id?: string | null;
}

interface DemandaDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  demanda: Demanda | null;
  onUpdate: (id: string, values: Partial<Demanda>) => Promise<unknown>;
  onDelete: (id: string) => Promise<void>;
  onDuplicate: (demanda: Demanda) => Promise<void>;
  /** Abre o diálogo "Enviar para o Roadmap" (criar ou ligar). */
  onEnviarRoadmap?: (demanda: Demanda) => void;
  clientes: { id: string; nome: string; agencia?: string }[];
  columns: { id: string; title: string; color: string; hex: string }[];
}

export function DemandaDrawer({
  isOpen,
  onClose,
  demanda,
  onUpdate,
  onDelete,
  onDuplicate,
  onEnviarRoadmap,
  clientes,
  columns,
}: DemandaDrawerProps) {
  const navigate = useNavigate();
  const { label: labelAgencia } = useAgencias();
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  
  const titleTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const descTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (demanda) {
      setTitulo(demanda.titulo || "");
      setDescricao(demanda.descricao || "");
    }
  }, [demanda]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [onClose]);

  if (!demanda) return null;

  const handleTitleBlur = () => {
    if (titulo === demanda.titulo) return;
    // O cliente acompanha o título editado: sai o que só estava pelo nome antigo, entra o que o novo cita
    const troca = clientesAoEditarTitulo(demanda, demanda.titulo, titulo, clientes);
    saveUpdate(troca ? { titulo, ...troca } : { titulo });
    if (troca) {
      const nomes = clientesDaDemanda(troca).map((id) => clientes.find((c) => c.id === id)?.nome ?? "cliente");
      toast.success(`Cliente: ${nomes.join(" + ")}`);
    }
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      (e.target as HTMLElement).blur();
    }
  };

  const handleDescChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newVal = e.target.value;
    setDescricao(newVal);
    
    if (descTimeoutRef.current) clearTimeout(descTimeoutRef.current);
    
    descTimeoutRef.current = setTimeout(() => {
      saveUpdate({ descricao: newVal });
    }, 500);
  };

  const saveUpdate = async (values: Partial<Demanda>) => {
    setIsSaving(true);
    await onUpdate(demanda.id, values);
    setIsSaving(false);
    setShowSaved(true);
    setTimeout(() => setShowSaved(false), 2000);
  };

  const handleDateSelect = (date: Date | undefined) => {
    if (!date || !demanda) return;
    
    const isoDate = date.toISOString().split('T')[0];
    const updates: Partial<Demanda> = { proxima_execucao: isoDate };
    
    // Automatizar a configuração baseada no dia escolhido
    if (demanda.frequencia_tipo === 'mensal') {
      updates.frequencia_dia_mes = date.getDate();
    } else if (demanda.frequencia_tipo === 'semanal') {
      // 0 é domingo no extract(dow) do Postgres, getDay() também retorna 0 para domingo
      updates.frequencia_dias_semana = [date.getDay().toString()];
    }
    
    saveUpdate(updates);
  };

  const currentColumn = columns.find(c => c.id === demanda.status);
  // Agendada: a coluna é escondida (não vem em `columns`) e a data é obrigatória (CHECK no banco)
  const agendada = demanda.status === COLUNA_AGENDADAS;
  // Card recorrente (mãe) não tem "atraso" de entrega — mesmo critério do card no quadro
  const atraso = demanda.status !== "feito" && demanda.status !== "recorrentes"
    ? diasDeAtraso(demanda.prazo, hojeBrasilia())
    : 0;
  const creationDate = demanda.created_at
    ? formatDistanceToNow(new Date(demanda.created_at), { addSuffix: true, locale: ptBR })
    : "";

  return (
    <>
      {/* Backdrop for mobile, but non-blocking for desktop as requested (though typically a drawer has a backdrop, the prompt says "kanban continues interactive in background") */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/5 z-40 lg:hidden" 
          onClick={onClose}
        />
      )}
      
      <div className={cn(
        "fixed inset-y-0 right-0 z-50 w-full lg:w-[40%] bg-white dark:bg-zinc-950 border-l shadow-2xl transition-transform duration-300 ease-in-out flex flex-col",
        isOpen ? "translate-x-0" : "translate-x-full"
      )}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 pb-2">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={onClose} className="h-8 w-8">
              <X size={18} />
            </Button>
          </div>
          
          <div className="flex items-center gap-2">
            {showSaved && (
              <span className="text-[10px] text-zinc-400 animate-in fade-in fade-out duration-500">Salvo</span>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 text-xs gap-1.5">
                  Mover para <ChevronDown size={14} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {columns.map(col => (
                  <DropdownMenuItem 
                    key={col.id} 
                    onClick={() => saveUpdate({ status: col.id })}
                    className="gap-2"
                  >
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: col.hex }} />
                    {col.title}
                    {demanda.status === col.id && <Check size={14} className="ml-auto" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-8 py-4 space-y-6">
          {/* Title input */}
          <div className="space-y-1">
            <textarea
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              onBlur={handleTitleBlur}
              onKeyDown={handleTitleKeyDown}
              className="w-full text-3xl font-bold bg-transparent border-none focus:ring-0 p-0 resize-none min-h-[40px] leading-tight placeholder:text-zinc-300 dark:placeholder:text-zinc-800"
              placeholder="Sem título"
              rows={1}
              onInput={(e) => {
                const target = e.target as HTMLTextAreaElement;
                target.style.height = 'auto';
                target.style.height = target.scrollHeight + 'px';
              }}
            />
          </div>

          {/* Metadata */}
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-[120px,1fr] items-center gap-2 group">
              <div className="flex items-center gap-2 text-zinc-400">
                <Clock size={14} />
                <span>Status</span>
              </div>
              <div className="flex items-center">
                {currentColumn && (
                  <Badge 
                    variant="outline" 
                    className="text-[11px] py-0 h-5"
                    style={{ 
                      borderColor: currentColumn.hex, 
                      color: currentColumn.hex,
                      backgroundColor: `${currentColumn.hex}10` 
                    }}
                  >
                    {currentColumn.title}
                  </Badge>
                )}
                {agendada && (
                  <Badge variant="outline" className="text-[11px] py-0 h-5 gap-1">
                    <CalendarClock size={11} />
                    Agendada
                  </Badge>
                )}
              </div>
            </div>

            <div className="grid grid-cols-[120px,1fr] items-center gap-2">
              <div className="flex items-center gap-2 text-zinc-400">
                <CalendarIcon size={14} />
                <span>Criado</span>
              </div>
              <div className="text-zinc-500">
                {creationDate}
              </div>
            </div>

            {(
              <div className="grid grid-cols-[120px,1fr] items-center gap-2">
                <div className="flex items-center gap-2 text-zinc-400">
                  <User size={14} />
                  <span>Cliente</span>
                </div>
                <div className="flex items-center">
                  <ClientePicker
                    clientes={clientes}
                    clienteIdAtual={demanda.cliente_id}
                    pessoalAtual={demanda.pessoal}
                    agenciaIdAtual={demanda.agencia_id}
                    clientesExtrasAtuais={demanda.clientes_extras}
                    variosClientes
                    onEscolher={(valor) => saveUpdate(valor)}
                  >
                    <button className="text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 px-1.5 py-0.5 rounded transition-colors text-left truncate max-w-full">
                      {demanda.pessoal
                        ? "Pessoal"
                        : demanda.agencia_id
                          ? `${labelAgencia(demanda.agencia_id)} (agência)`
                          : demanda.cliente_id
                            ? clientesDaDemanda(demanda)
                                .map((id) => clientes.find((c) => c.id === id)?.nome || (id === demanda.cliente_id ? demanda.clientes?.nome : null))
                                .filter(Boolean)
                                .join(" + ") || "Cliente"
                            : "Adicionar cliente"}
                    </button>
                  </ClientePicker>
                </div>
              </div>
            )}

            <div className="grid grid-cols-[120px,1fr] items-center gap-2">
              <div className="flex items-center gap-2 text-zinc-400">
                <CalendarDays size={14} />
                <span>Entrega</span>
              </div>
              <div className="flex items-center gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <button className="text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 px-1.5 py-0.5 rounded transition-colors text-left">
                      {demanda.prazo
                        ? `${formatarDataCurta(demanda.prazo)} · ${NOMES_DIA[parsePrazoLocal(demanda.prazo).getDay()].toLowerCase()}`
                        : "Definir data"}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={demanda.prazo ? parsePrazoLocal(demanda.prazo) : undefined}
                      onSelect={(date) => date && saveUpdate({ prazo: format(date, "yyyy-MM-dd") })}
                      initialFocus
                      locale={ptBR}
                    />
                  </PopoverContent>
                </Popover>
                {demanda.prazo && !agendada && (
                  <button
                    type="button"
                    title="Remover data"
                    className="text-zinc-300 hover:text-destructive transition-colors"
                    onClick={() => saveUpdate({ prazo: null })}
                  >
                    <X size={12} />
                  </button>
                )}
                {atraso > 0 && (
                  <span className="text-red-500 text-xs">
                    Atrasada há {atraso} {atraso === 1 ? "dia" : "dias"}
                  </span>
                )}
              </div>
            </div>

            {/* Roadmap — demanda de passo de onboarding herda o roadmap do passo, sem envio manual */}
            {!demanda.processo_passo_id && demanda.status !== "recorrentes" && (demanda.roadmap_id || onEnviarRoadmap) && (
              <div className="grid grid-cols-[120px,1fr] items-center gap-2">
                <div className="flex items-center gap-2 text-zinc-400">
                  <MapIcon size={14} />
                  <span>Roadmap</span>
                </div>
                <div className="flex items-center gap-2">
                  {demanda.roadmap_id ? (
                    <>
                      <button
                        type="button"
                        className="text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 px-1.5 py-0.5 rounded transition-colors text-left"
                        onClick={() => navigate({ to: "/roadmap", search: { id: demanda.roadmap_id ?? undefined } })}
                      >
                        Abrir roadmap
                      </button>
                      <button
                        type="button"
                        title="Desligar do roadmap"
                        className="inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-destructive transition-colors"
                        onClick={() => saveUpdate({ roadmap_id: null })}
                      >
                        <Unlink size={12} /> Desligar
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 px-1.5 py-0.5 rounded transition-colors text-left"
                      onClick={() => onEnviarRoadmap?.(demanda)}
                    >
                      Enviar para o Roadmap
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Add field placeholder button */}
            <div className="pt-2 flex flex-wrap gap-2">
               <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="h-7 text-[11px] text-zinc-400 gap-1.5 px-1.5 hover:text-zinc-600">
                    <Plus size={12} /> Adicionar campo
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem className="text-xs" onClick={() => saveUpdate({ recorrente: true, frequencia_tipo: 'semanal' })}>Recorrência</DropdownMenuItem>
                  <DropdownMenuItem className="text-xs">Prioridade</DropdownMenuItem>
                  <DropdownMenuItem className="text-xs">Prazo</DropdownMenuItem>
                  <DropdownMenuItem className="text-xs">Tags</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <Separator className="my-6 opacity-50" />

          {/* Recurrence Section */}
          {demanda.recorrente && (
            <div className="space-y-4 border rounded-lg p-4 bg-zinc-50/50 dark:bg-zinc-900/50">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                <Repeat size={16} className="text-primary" />
                <span>Configuração de Recorrência</span>
              </div>
              
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="space-y-1">
                  <span className="text-zinc-400">Tipo</span>
                  <Select 
                    value={demanda.frequencia_tipo || "semanal"} 
                    onValueChange={(val) => {
                      const updates: Partial<Demanda> = { frequencia_tipo: val };
                      
                      // Ajustar parâmetros baseados na data atual se existir
                      if (demanda.proxima_execucao) {
                        const date = new Date(demanda.proxima_execucao + "T12:00:00");
                        if (val === 'mensal') {
                          updates.frequencia_dia_mes = date.getDate();
                        } else if (val === 'semanal') {
                          updates.frequencia_dias_semana = [date.getDay().toString()];
                        }
                      }
                      
                      saveUpdate(updates);
                    }}
                  >
                    <SelectTrigger className="h-7 text-xs border-none bg-transparent p-0 focus:ring-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="diaria" className="text-xs">Diária</SelectItem>
                      <SelectItem value="semanal" className="text-xs">Semanal</SelectItem>
                      <SelectItem value="quinzenal" className="text-xs">Quinzenal</SelectItem>
                      <SelectItem value="mensal" className="text-xs">Mensal</SelectItem>
                      <SelectItem value="customizada" className="text-xs">Customizada</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <span className="text-zinc-400">Próxima Execução</span>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="ghost" className="h-7 text-xs p-0 hover:bg-transparent font-medium flex gap-2">
                        <CalendarIcon size={12} className="text-zinc-400" />
                        {demanda.proxima_execucao 
                          ? format(new Date(demanda.proxima_execucao + "T12:00:00"), "dd/MM/yyyy")
                          : "Escolher dia"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={demanda.proxima_execucao ? new Date(demanda.proxima_execucao + "T12:00:00") : undefined}
                        onSelect={handleDateSelect}
                        initialFocus
                        locale={ptBR}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              <div className="pt-2 flex gap-2">
                <Button variant="outline" size="sm" className="h-7 text-[10px] gap-1.5" onClick={() => onUpdate(demanda.id, { recorrente: false })}>
                  Desativar Recorrência
                </Button>
              </div>
            </div>
          )}

          {/* Description area */}
          <div className="space-y-2">
            <textarea
              value={descricao}
              onChange={handleDescChange}
              placeholder="Adicione uma descrição..."
              className="w-full min-h-[300px] bg-transparent border-none focus:ring-0 p-0 resize-none leading-relaxed text-[15px] placeholder:text-zinc-300 dark:placeholder:text-zinc-800"
            />
          </div>
        </div>

        {/* Footer actions */}
        <div className="p-4 border-t bg-zinc-50/50 dark:bg-zinc-900/50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Button 
              variant="ghost" 
              size="sm" 
              className="text-zinc-500 hover:text-zinc-900 h-8 gap-1.5 text-xs"
              onClick={() => onDuplicate(demanda)}
            >
              <Copy size={14} /> Duplicar
            </Button>
            <Button 
              variant="ghost" 
              size="sm" 
              className="text-zinc-500 hover:text-destructive h-8 gap-1.5 text-xs"
              onClick={() => {
                onDelete(demanda.id);
              }}
            >
              <Trash2 size={14} /> Remover
            </Button>
          </div>
          
          <div className="text-[10px] text-zinc-400 italic">
            Salvo automaticamente
          </div>
        </div>
      </div>
    </>
  );
}
