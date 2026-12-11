import { test } from "node:test";
import assert from "node:assert/strict";
import { mesmoPasso, montarMensagem, nomeCurto, ordenar, ordenarPorPrazo, prazoDeTexto, prazoTexto, paraTemplate, passosDeTemplate, preposicao, sugestoes, tituloCliente, tituloEquipe, type Passo, type PassoTemplate } from "./checklist.ts";

const p = (parte: Passo["parte"], texto: string, extra: Partial<Passo> = {}): Passo =>
  ({ id: texto, parte, texto, prazo: null, concluido: false, drive: false, link: "", ...extra });

test("preposição: título, empresa e nome", () => {
  for (const [nome, esperado] of [
    ["Dr. Eduardo Sousa", "do"], ["Dr Eduardo Sousa", "do"], ["Dra Ana Paula", "da"], ["Sra. Lúcia", "da"],
    ["Clínica Sorriso", "da"], ["Instituto Vida", "do"], ["Mariana Costa", "da"], ["Beatriz Lima", "da"],
    ["Gisele Moda", "da"], ["Simone Alves", "da"], ["Carlos Silva", "do"], ["Kobe Growth", "do"],
  ] as const) assert.equal(preposicao(nome), esperado, nome);
});

test("nome curto: título + primeiro nome; sem título, o nome inteiro", () => {
  assert.equal(nomeCurto("Dr Eduardo Sousa"), "Dr Eduardo");
  assert.equal(nomeCurto("  Clínica Sorriso  "), "Clínica Sorriso");
  assert.equal(tituloCliente("Dr. Eduardo Sousa"), "Da parte do Dr. Eduardo:");
  assert.equal(tituloCliente("Mariana Costa"), "Da parte da Mariana Costa:");
});

test("título da equipe: agência ou 'nossa parte' nos pessoais", () => {
  assert.equal(tituloEquipe("effect", "Effect"), "Da parte da Effect:");
  assert.equal(tituloEquipe("pessoais", "Pessoais"), "Da nossa parte:");
});

test("concluídos primeiro, ordem estável", () => {
  const r = ordenar([p("nossa", "a"), p("nossa", "b", { concluido: true }), p("nossa", "c"), p("nossa", "d", { concluido: true })]);
  assert.deepEqual(r.map((x) => x.texto), ["b", "d", "a", "c"]);
});

test("template ida e volta mantém parte, texto e drive", () => {
  const t = [{ parte: "cliente" as const, texto: "Enviar materiais.", drive: true }];
  const ps = passosDeTemplate(t);
  assert.equal(ps[0].concluido, false);
  assert.equal(ps[0].prazo, null);
  assert.ok(ps[0].id);
  assert.deepEqual(paraTemplate(ps), t);
});

test("mensagem no formato do WhatsApp", () => {
  const texto = montarMensagem({
    cliente: "Dr. Eduardo Sousa", aguia: true, tituloNossa: "Da parte da Effect:", tituloCliente: "Da parte do Dr Eduardo:",
    passos: [
      p("nossa", "Criar e enviar o planejamento estratégico do projeto.", { prazo: "2026-12-09" }),
      p("nossa", "Campanhas ativas.", { prazo: "2026-12-16", concluido: true, drive: true, link: "https://x" }),
      p("nossa", "   "),
      p("cliente", "Conceder acesso ao Google Ads."),
      p("cliente", "Enviar os *materiais*\npela pasta.", { drive: true, link: " https://drive.google.com/a " }),
      p("cliente", "Link desligado.", { drive: false, link: "https://nao" }),
    ],
  });
  assert.equal(texto, [
    "🦅 *CHECKLIST DE PRÓXIMOS PASSOS - DR. EDUARDO SOUSA*",
    "0% 🟩🟩⬜⬜⬜⬜⬜⬜⬜⬜ 100%\nPorcentagem de conclusão do onboarding: 20%",
    "*Da parte da Effect:*",
    "🔵 *Campanhas ativas.*\n- _Concluído_ ✅\n🔵 *Criar e enviar o planejamento estratégico do projeto.*\n- *Prazo*: _até 09/12_",
    "*Da parte do Dr Eduardo:*",
    "⚪ *Conceder acesso ao Google Ads.*\n⚪ *Enviar os materiais pela pasta.*\nhttps://drive.google.com/a\n⚪ *Link desligado.*",
  ].join("\n\n"));
});

test("sem águia e seção vazia some", () => {
  const texto = montarMensagem({ cliente: "Loja X", aguia: false, tituloNossa: "Da parte da Alt:", tituloCliente: "Da parte da Loja X:", passos: [p("nossa", "Passo.")] });
  assert.equal(texto, "*CHECKLIST DE PRÓXIMOS PASSOS - LOJA X*\n\n0% ⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜ 100%\nPorcentagem de conclusão do onboarding: 0%\n\n*Da parte da Alt:*\n\n🔵 *Passo.*");
});

const PADROES: PassoTemplate[] = [
  { parte: "nossa", texto: "Criar e enviar o planejamento estratégico do projeto.", drive: false },
  { parte: "nossa", texto: "Configurar o Pixel da Meta e os eventos de conversão.", drive: false },
  { parte: "nossa", texto: "Campanhas ativas no Google Ads.", drive: false },
  { parte: "cliente", texto: "Conceder à nossa equipe acesso à conta do Google Ads.", drive: false },
  { parte: "cliente", texto: "Enviar os materiais disponíveis pela pasta do Google Drive.", drive: true },
];
const textos = (r: { itens: PassoTemplate[] }) => r.itens.map((x) => x.texto);

test("sugestões: vazio lista todos da parte", () => {
  assert.equal(sugestoes(PADROES, "nossa", "  ").itens.length, 3);
  assert.equal(sugestoes(PADROES, "cliente", "").itens.length, 2);
});

test("sugestões: erro de digitação, acento e palavras coladas", () => {
  assert.deepEqual(textos(sugestoes(PADROES, "nossa", "planejamneto")), ["Criar e enviar o planejamento estratégico do projeto."]);
  assert.deepEqual(textos(sugestoes(PADROES, "nossa", "conversao pixel")), ["Configurar o Pixel da Meta e os eventos de conversão."]);
  assert.deepEqual(textos(sugestoes(PADROES, "cliente", "materiaisdisponiveis")), ["Enviar os materiais disponíveis pela pasta do Google Drive."]);
  assert.deepEqual(textos(sugestoes(PADROES, "nossa", "googleads")), ["Campanhas ativas no Google Ads."]);
});

test("sugestões: respeita a parte, tira o idêntico e mostra parecidos", () => {
  assert.equal(sugestoes(PADROES, "cliente", "pixel").itens.length, 0);
  assert.equal(sugestoes(PADROES, "nossa", "campanhas ativas no google ads").itens.length, 0);
  const r = sugestoes(PADROES, "nossa", "campanhas ativas tiktok");
  assert.deepEqual(textos(r), ["Campanhas ativas no Google Ads."]);
  assert.ok(r.mensagem);
  assert.ok(mesmoPasso("Campanhas ativas.", "campanhas  ATIVAS"));
});

test("prazo dd/mm: ano inferido, sem ano na tela", () => {
  const hoje = new Date(2026, 11, 10); // 10/12/2026
  assert.equal(prazoDeTexto("11/12", hoje), "2026-12-11");
  assert.equal(prazoDeTexto("05/12", hoje), "2026-12-05"); // atrasado há poucos dias: mesmo ano
  assert.equal(prazoDeTexto("15/01", hoje), "2027-01-15"); // já passou há meses: ano seguinte
  assert.equal(prazoDeTexto("20/12", new Date(2027, 0, 5)), "2026-12-20"); // virada do ano, atrasado
  assert.equal(prazoDeTexto("29/02", hoje), "2028-02-29");
  assert.equal(prazoDeTexto("31/02", hoje), null);
  assert.equal(prazoDeTexto("1/2", hoje), null);
  assert.equal(prazoTexto("2026-12-09"), "09/12");
  assert.equal(prazoTexto(null), "");
});

test("ordenar: concluídos no topo, o resto mantém a ordem", () => {
  const r = ordenar([p("nossa", "c", { prazo: "2026-12-20" }), p("nossa", "feito", { concluido: true }), p("nossa", "a", { prazo: "2026-12-10" })]);
  assert.deepEqual(r.map((x) => x.texto), ["feito", "c", "a"]);
});
test("ordenarPorPrazo: concluídos, depois por data, depois sem data; outra parte intacta", () => {
  const r = ordenarPorPrazo([
    p("nossa", "c", { prazo: "2026-12-20" }), p("nossa", "livre", { semData: true, prazo: "2026-12-01" }), p("cliente", "x", { prazo: "2026-12-30" }),
    p("nossa", "a", { prazo: "2026-12-10" }), p("nossa", "feito", { concluido: true, prazo: "2026-12-31" }), p("nossa", "sem"),
  ], "nossa");
  assert.deepEqual(r.filter((x) => x.parte === "nossa").map((x) => x.texto), ["feito", "a", "c", "livre", "sem"]);
  assert.equal(r[0].texto, "x");
});
test("prazo sem data: texto livre na mensagem e fora da ordem por data", () => {
  const txt = montarMensagem({ cliente: "X", aguia: false, tituloNossa: "N:", tituloCliente: "C:", passos: [
    p("nossa", "Edição de vídeo", { semData: true, prazoLivre: " depende *do* cliente ", prazo: "2026-12-01" }),
    p("nossa", "Sem texto", { semData: true }),
    p("nossa", "Pronto", { semData: true, prazoLivre: "x", concluido: true }),
  ] });
  assert.equal(txt, "*CHECKLIST DE PRÓXIMOS PASSOS - X*\n\n0% 🟩🟩🟩⬜⬜⬜⬜⬜⬜⬜ 100%\nPorcentagem de conclusão do onboarding: 33%\n\n*N:*\n\n🔵 *Pronto*\n- _Concluído_ ✅\n🔵 *Edição de vídeo*\n- *Prazo*: _depende do cliente_\n🔵 *Sem texto*");
});
