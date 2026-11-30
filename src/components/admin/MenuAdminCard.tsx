import { PanelLeft, GripVertical } from "lucide-react";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { useSensoresArrastar } from "@/lib/arrastar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useConfig } from "@/lib/appConfig";
import { NAV_GROUPS } from "@/lib/nav";
import { MENU_FIXOS, alternarOculta, normalizarMenu, type MenuConfig } from "@/lib/menuConfig";

const CFG_VAZIA: MenuConfig = { ocultas: [], ordem: {} };

// Mesma regra de ordenação do aplicarMenu, mas sem filtrar as ocultas: aqui elas
// continuam na lista (só ficam esmaecidas), para dar para reexibi-las.
function ordenarGrupo<L extends { to: string }>(links: L[], ordem: string[]): L[] {
  const pos = (to: string) => {
    const i = ordem.indexOf(to);
    return i < 0 ? ordem.length + links.findIndex((l) => l.to === to) : i;
  };
  return [...links].sort((a, b) => pos(a.to) - pos(b.to));
}

function LinhaMenu({ id, className, children }: { id: string; className?: string; children: (handle: React.ReactNode) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const handle = (
    <button type="button" className="shrink-0 cursor-grab touch-none text-muted-foreground hover:text-foreground active:cursor-grabbing" title="Arrastar para mudar a posição" {...attributes} {...listeners}>
      <GripVertical size={16} />
    </button>
  );
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn(className, isDragging && "relative z-10 bg-background shadow-md")}>
      {children(handle)}
    </div>
  );
}

/**
 * Card da aba Admin para configurar o menu lateral: quais abas aparecem e a
 * ordem dentro de cada grupo. Demandas e Admin (MENU_FIXOS) nunca somem.
 */
export function MenuAdminCard() {
  const [cfg, salvarCfg, carregando] = useConfig<MenuConfig | null>("menu", null);
  const atual = normalizarMenu(cfg) ?? CFG_VAZIA;
  const sensors = useSensoresArrastar(4, sortableKeyboardCoordinates);

  const salvar = async (novo: MenuConfig) => {
    try {
      await salvarCfg(novo);
      window.dispatchEvent(new Event("menu-config"));
    } catch (e: any) {
      toast.error(e.message || "Erro ao salvar o menu");
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><PanelLeft size={18} /> Menu lateral</CardTitle>
        <CardDescription>Escolha quais abas aparecem e a ordem de cada grupo (arraste pela alça). Demandas e Admin ficam sempre visíveis.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {NAV_GROUPS.map((group) => {
          const ordem = atual.ordem[group.title] ?? [];
          const links = ordenarGrupo(group.links, ordem);
          const tos = links.map((l) => l.to);
          return (
            <div key={group.title}>
              <p className="px-1 mb-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.15em] text-muted-foreground">{group.title}</p>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                modifiers={[restrictToVerticalAxis, restrictToParentElement]}
                onDragEnd={(e: DragEndEvent) => {
                  const de = tos.indexOf(String(e.active.id));
                  const para = e.over ? tos.indexOf(String(e.over.id)) : -1;
                  if (de < 0 || para < 0 || de === para) return;
                  salvar({ ...atual, ordem: { ...atual.ordem, [group.title]: arrayMove(tos, de, para) } });
                }}
              >
                <SortableContext items={tos} strategy={verticalListSortingStrategy} disabled={carregando}>
                  <div className="divide-y rounded-md border">
                    {links.map((link) => {
                      const fixo = MENU_FIXOS.includes(link.to);
                      const visivel = fixo || !atual.ocultas.includes(link.to);
                      return (
                        <LinhaMenu key={link.to} id={link.to} className={cn("flex items-center gap-3 px-3 py-2", !visivel && "opacity-50")}>
                          {(handle) => (
                            <>
                              {handle}
                              <span className="text-muted-foreground shrink-0">{link.icon}</span>
                              <span className="flex-1 text-sm font-medium truncate">{link.label}</span>
                              <Switch
                                checked={visivel}
                                disabled={carregando || fixo}
                                onCheckedChange={() => salvar(alternarOculta(atual, link.to))}
                                title={fixo ? "Sempre visível" : visivel ? "Ocultar do menu" : "Mostrar no menu"}
                              />
                            </>
                          )}
                        </LinhaMenu>
                      );
                    })}
                  </div>
                </SortableContext>
              </DndContext>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
