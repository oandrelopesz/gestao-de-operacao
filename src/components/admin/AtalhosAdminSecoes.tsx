import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function RelatoriosAdminSecao() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Relatórios</CardTitle>
        <CardDescription>Estes ajustes abrem direto na aba Relatórios, onde ficam os dados de cada cliente.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div><p className="font-medium">Métricas por template</p><p className="mb-2 text-muted-foreground">Quais números cada plataforma mostra no relatório.</p>
          <Button asChild variant="outline"><Link to="/relatorios" search={{ config: "metricas" }}>Abrir métricas</Link></Button></div>
        <div><p className="font-medium">Visibilidade</p><p className="mb-2 text-muted-foreground">Clientes e agências que ficam fora dos relatórios.</p>
          <Button asChild variant="outline"><Link to="/relatorios" search={{ config: "ocultar" }}>Abrir visibilidade</Link></Button></div>
        <div><p className="font-medium">Envio</p><p className="mb-2 text-muted-foreground">Sequências e modelos de mensagem ficam na aba Envio.</p>
          <Button asChild variant="outline"><Link to="/relatorios" search={{}}>Abrir Relatórios</Link></Button></div>
      </CardContent>
    </Card>
  );
}

export function AtendimentoAdminSecao() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Atendimento</CardTitle>
        <CardDescription>Grupo de WhatsApp de cada cliente (o mesmo usado em Relatórios e Checklist), clientes ocultos e arquivados.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild variant="outline"><Link to="/atendimento" search={{ config: "clientes" }}>Abrir clientes do Atendimento</Link></Button>
      </CardContent>
    </Card>
  );
}
