import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EMAILS_ADS } from "@/components/relatorios/PromptContaDialog";

type Plataforma = "google" | "meta";

/* Portfólios da Meta onde o usuário "Relatórios Leitura" precisa de acesso total. */
const PORTFOLIOS_META = ["André Lopes - Portfólio", "Spike & Co", "Alt Digital", "Effect Digital Marketing"];

export function promptSaldoGoogle(cliente: string, email: string): string {
  const c = cliente.trim() || "(NOME DO CLIENTE)";
  return `Conecte a conta do Google Ads do cliente "${c}" à aba Saldo do sistema. A conta está no e-mail ${email}. Faça tudo; eu só autorizo.

Passo a passo (siga na ordem, no Chrome com a extensão):
1. Abra ads.google.com logado em ${email} e entre na conta do cliente "${c}". Se houver mais de uma parecida, pare e me pergunte qual. Anote o ID (xxx-xxx-xxxx).
2. Confirme que o ID existe em relatorios_contas (plataforma google, ativa, ligada ao cliente). Se faltar, cadastre. Confira também se o cliente tem a linha de Google em saldo_ads (verba e forma de pagamento); se faltar, crie e me diga o que ficou em branco.
3. Ferramentas > Ações em massa > Scripts. NÃO mexa em scripts que já existam; crie um novo chamado "Saldo real - sistema".
4. O código é o de infra/saldo-google/saldo-google-conta.gs do repositório, com DRY_RUN = false e a chave SALDO_GOOGLE_KEY de C:\\Users\\Andre\\.gestao\\saldo-google.env no lugar de COLE_AQUI_A_CHAVE. Nunca imprima, cole no chat nem grave a chave em outro lugar. Injete o código pelo CodeMirror (document.querySelector('.CodeMirror').CodeMirror.setValue), passando o texto pelo localStorage entre abas se precisar. Não devolva textos com a chave no resultado do JavaScript.
5. Salve e me peça para clicar em Autorizar (escolho ${email}, Avançado, Ir para..., Permitir). Se o popup não abrir, é bloqueio de pop-up do Chrome. Só depois use "Executar sem visualizar". Se aparecer "Falha devido a erros de autorização", me peça para autorizar de novo.
6. Abra o log e confirme que o script leu a conta. Depois confira em saldo_leituras que a leitura chegou (saldo, tipo e pagamento) e que o valor bate com a tela de Faturamento do Google Ads. Conta com cartão não tem saldo legível: só o estado do pagamento.
7. Agende a execução "Por hora" (Frequência na lista de scripts).
8. Veja na aba Saldo se a linha do cliente apareceu com selo "Real". Registre no cofre do Obsidian e me diga o resultado. Nunca use estimativa.`;
}

export function promptSaldoMeta(cliente: string, portfolio: string): string {
  const c = cliente.trim() || "(NOME DO CLIENTE)";
  return `Conecte a conta de anúncios da Meta do cliente "${c}" à aba Saldo do sistema. A conta está no portfólio "${portfolio}". Faça tudo; eu só autorizo.

Passo a passo:
1. No Chrome, em business.facebook.com > Configurações do portfólio "${portfolio}" > Usuários do sistema, abra "Relatórios Leitura" > Atribuir ativos > Contas de anúncios. Marque a conta de "${c}" e ligue "Gerenciar contas de anúncios" (acesso total). Só com acesso total a API devolve o texto "Saldo disponível" mesmo com cartão ou Pix. Se a conta for de outro portfólio e só aceitar acesso parcial, me avise.
2. Confirme que a conta existe em relatorios_contas (plataforma meta, ativa, ligada ao cliente) e que o cliente tem a linha de Meta em saldo_ads.
3. Dispare a rotina do portfólio (saldo_real_rotina) e confira em saldo_leituras: tipo, saldo e pagamento.
4. Compare com o Gerenciador (Faturamento > Saldo disponível, saldo devedor, status do pagamento). Não bata nada que não confira; me diga a diferença.
5. Veja na aba Saldo se a linha apareceu com selo "Real". Registre no cofre do Obsidian e me diga o resultado. Nunca use estimativa.`;
}

export function PromptContaSaldoDialog({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const [plataforma, setPlataforma] = useState<Plataforma>("google");
  const [cliente, setCliente] = useState("");
  const [email, setEmail] = useState(EMAILS_ADS[0]);
  const [portfolio, setPortfolio] = useState(PORTFOLIOS_META[0]);
  const prompt = plataforma === "google" ? promptSaldoGoogle(cliente, email) : promptSaldoMeta(cliente, portfolio);

  const copiar = async () => {
    try { await navigator.clipboard.writeText(prompt); toast.success("Prompt copiado."); }
    catch { toast.error("Não foi possível copiar. Selecione o texto e copie à mão."); }
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Conectar conta ao Saldo</DialogTitle>
          <DialogDescription>Informe a plataforma, o cliente e o e-mail ou portfólio. Copie o prompt e cole no chat do Claude.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-[9rem_1fr_16rem]">
          <label className="space-y-1 text-sm">Plataforma
            <select value={plataforma} onChange={(e) => setPlataforma(e.target.value as Plataforma)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
              <option value="google">Google Ads</option>
              <option value="meta">Meta Ads</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">Nome do cliente
            <Input value={cliente} onChange={(e) => setCliente(e.target.value)} placeholder="Ex.: Dra Carine Lopes" />
          </label>
          {plataforma === "google" ? (
            <label className="space-y-1 text-sm">E-mail da conta
              <select value={email} onChange={(e) => setEmail(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {EMAILS_ADS.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
            </label>
          ) : (
            <label className="space-y-1 text-sm">Portfólio
              <select value={portfolio} onChange={(e) => setPortfolio(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {PORTFOLIOS_META.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
          )}
        </div>
        <Textarea readOnly value={prompt} className="h-72 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>Fechar</Button>
          <Button onClick={copiar} disabled={!cliente.trim()}><Copy className="mr-1.5 h-4 w-4" />Copiar prompt</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
