import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PassosPadrao } from "@/components/checklist/PassosPadrao";
import { TemplatesChecklist } from "@/components/checklist/TemplatesChecklist";
import { listarPassosPadrao, listarTemplates, type PassoPadrao, type TemplateChecklist } from "@/lib/checklistApi";

/** Templates e passos padrão do Checklist de onboarding (os mesmos editores da aba). */
export function ChecklistAdminSecao() {
  const [templates, setTemplates] = useState<TemplateChecklist[]>([]);
  const [padroes, setPadroes] = useState<PassoPadrao[]>([]);
  const carregar = useCallback(async () => {
    try { const [t, p] = await Promise.all([listarTemplates(), listarPassosPadrao()]); setTemplates(t); setPadroes(p); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erro ao carregar"); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  return (
    <>
      <Card>
        <CardHeader><CardTitle>Templates</CardTitle><CardDescription>Os modelos de passos para cada combinação de plataformas.</CardDescription></CardHeader>
        <CardContent><TemplatesChecklist templates={templates} padroes={padroes} onMudou={() => void carregar()} /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Passos padrão</CardTitle><CardDescription>As sugestões que aparecem ao digitar um passo no checklist.</CardDescription></CardHeader>
        <CardContent><PassosPadrao padroes={padroes} onMudou={() => void carregar()} /></CardContent>
      </Card>
    </>
  );
}
