import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

/* Os dois e-mails do André que acessam contas do Google Ads. Troque aqui se mudar. */
export const EMAILS_ADS = ["contato@andrelopes.digital", "oandrelopesz@gmail.com"];

/** Monta o prompt que o André cola no chat para o Claude conectar uma conta nova do Google Ads ao sistema. */
export function promptConectarConta(nome: string, email: string): string {
  return `Conecte a conta do Google Ads "${nome.trim() || "(NOME DA CONTA)"}" ao sistema de Relatórios. A conta está no e-mail ${email}. Faça tudo; eu só autorizo.

Passo a passo (siga na ordem, no Chrome com a extensão):
1. Abra ads.google.com logado em ${email} e troque para a conta "${nome.trim() || "(NOME DA CONTA)"}". Se houver mais de uma parecida, pare e me pergunte qual.
2. Vá em Ferramentas > Ações em massa > Scripts. NÃO mexa em scripts que já existam; crie um novo, chamado "Relatorios Gestao".
3. O código é o de tools/google-ads-script/relatorios.js do repositório, com a chave RELATORIOS_INGEST_KEY de C:\\Users\\Andre\\.gestao\\relatorios.env no lugar de COLE_A_CHAVE_AQUI. Nunca imprima, cole no chat nem grave a chave em outro lugar. Para colocar a chave no editor, injete o código pelo CodeMirror (document.querySelector('.CodeMirror').CodeMirror.setValue) por JavaScript, passando o texto pelo localStorage entre abas se precisar. Não devolva location.href nem textos com a chave no resultado do JavaScript.
4. Salve o script e me peça para clicar em Autorizar (escolho o e-mail ${email}, Avançado, Ir para..., Permitir). Só depois use "Executar sem visualizar". Se aparecer "Falha devido a erros de autorização", me peça para autorizar de novo.
5. Abra o log e confirme "HTTP 200". Se falhar, leia o erro completo e corrija.
6. Em gestao.andrelopes.digital/relatorios, abra o cliente dono da conta, ligue a conta recém-chegada a ele (Configurações), aplique o template de métricas do Google e gere um relatório de teste com "Últimos 30 dias". Confira o texto.
7. Volte ao script e agende execução diária entre 22:00 e 23:00 (Frequência na lista de scripts).
8. Registre no cofre do Obsidian e me diga o resultado. Lembrete: campanha desativada com dados entra com ⏸️ (desativada); nunca sugerir criativo novo nem mais verba.`;
}

export function PromptContaDialog({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState(EMAILS_ADS[0]);
  const prompt = promptConectarConta(nome, email);

  const copiar = async () => {
    try { await navigator.clipboard.writeText(prompt); toast.success("Prompt copiado."); }
    catch { toast.error("Não foi possível copiar. Selecione o texto e copie à mão."); }
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Conectar conta nova</DialogTitle>
          <DialogDescription>Informe a conta e o e-mail. Copie o prompt e cole no chat do Claude: ele sobe o script e liga a conta.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-[1fr_16rem]">
          <label className="space-y-1 text-sm">Nome da conta
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Dani Arruda - Psicóloga" />
          </label>
          <label className="space-y-1 text-sm">E-mail da conta
            <select value={email} onChange={(e) => setEmail(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
              {EMAILS_ADS.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </label>
        </div>
        <Textarea readOnly value={prompt} className="h-72 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>Fechar</Button>
          <Button onClick={copiar} disabled={!nome.trim()}><Copy className="mr-1.5 h-4 w-4" />Copiar prompt</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
