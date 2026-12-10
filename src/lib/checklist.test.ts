import { test } from "node:test";
import assert from "node:assert/strict";
import { mesmoPasso, montarMensagem, nomeCurto, ordenar, paraTemplate, passosDeTemplate, preposicao, sugestoes, tituloCliente, tituloEquipe, type Passo, type PassoTemplate } from "./checklist.ts";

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
    "*Da parte da Effect:*",
    "🔵 *Campanhas ativas.*\n_Concluído_ ✅",
    "🔵 *Criar e enviar o planejamento estratégico do projeto.*\n_Prazo: até 09/12_",
    "*Da parte do Dr Eduardo:*",
    "⚪ *Conceder acesso ao Google Ads.*",
    "⚪ *Enviar os materiais pela pasta.*\nhttps://drive.google.com/a",
    "⚪ *Link desligado.*",
  ].join("\n\n"));
});

test("sem águia e seção vazia some", () => {
  const texto = montarMensagem({ cliente: "Loja X", aguia: false, tituloNossa: "Da parte da Alt:", tituloCliente: "Da parte da Loja X:", passos: [p("nossa", "Passo.")] });
  assert.equal(texto, "*CHECKLIST DE PRÓXIMOS PASSOS - LOJA X*\n\n*Da parte da Alt:*\n\n🔵 *Passo.*");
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
