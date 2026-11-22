import test from "node:test";
import assert from "node:assert/strict";
import {
  acimaDoLimite, caminhoDe, ehLixo, filhosDe, formatarTamanhoGrande, fracaoDoR2, idsDescendentes, nomeUnico,
  planoDeUpload, podeMover, proximaOrdem, tamanhoDaPasta, tamanhoDoCurso, tipoDePrevia, type Material,
} from "./cursoMateriaisArvore.ts";

const m = (id: string, parent_id: string | null, tipo: Material["tipo"], nome: string, extra: Partial<Material> = {}): Material => ({
  id, curso_id: "c", parent_id, tipo, nome, descricao: null, ordem: 0, storage_path: null, arquivo_nome: null,
  tamanho: null, url: null, doc: null, conteudo: null, created_at: "", updated_at: "", ...extra,
});

const ARV: Material[] = [
  m("mod1", null, "pasta", "Módulo 1"),
  m("aula1", "mod1", "pasta", "Aula 1", { url: "https://x.com/a1" }),
  m("arq1", "aula1", "arquivo", "slides.pdf", { tamanho: 1000, storage_path: "p.pdf" }),
  m("arq2", "mod1", "arquivo", "extra.zip", { tamanho: 500, storage_path: "q.zip" }),
  m("solto", null, "arquivo", "geral.pdf", { tamanho: 10, storage_path: "r.pdf" }),
  m("lnk", null, "link", "Drive", { url: "https://drive.google.com" }),
];

test("limite de 200 MB por arquivo", () => {
  assert.equal(acimaDoLimite(200 * 1024 * 1024), false);
  assert.equal(acimaDoLimite(200 * 1024 * 1024 + 1), true);
});

test("ignora lixo de sistema", () => {
  for (const n of [".DS_Store", "Thumbs.db", "desktop.ini", "._foto.jpg"]) assert.equal(ehLixo(n), true, n);
  assert.equal(ehLixo("aula.pdf"), false);
});

test("planoDeUpload: pastas únicas, pai antes do filho, lixo fora", () => {
  const f = (path: string) => ({ name: path.split("/").pop()!, webkitRelativePath: path });
  const plano = planoDeUpload([
    f("Mod/Aula 1/a.pdf"), f("Mod/Aula 1/b.pdf"), f("Mod/Aula 2/c.pdf"), f("Mod/.DS_Store"), f("Mod/leia.txt"),
  ]);
  assert.deepEqual(plano.pastas, [["Mod"], ["Mod", "Aula 1"], ["Mod", "Aula 2"]]);
  assert.equal(plano.itens.length, 4);
  assert.deepEqual(plano.itens.find((i) => i.arquivo.name === "leia.txt")!.dirs, ["Mod"]);
});

test("planoDeUpload: arquivo solto (sem caminho relativo) fica sem pasta", () => {
  const plano = planoDeUpload([{ name: "a.pdf" }, { name: "b.pdf", webkitRelativePath: "" }]);
  assert.deepEqual(plano.pastas, []);
  assert.deepEqual(plano.itens.map((i) => i.dirs), [[], []]);
});

test("planoDeUpload: mesmo nome em pastas diferentes não colide", () => {
  const plano = planoDeUpload([{ name: "x", webkitRelativePath: "A/Aula/x" }, { name: "y", webkitRelativePath: "B/Aula/y" }]);
  assert.deepEqual(plano.pastas, [["A"], ["A", "Aula"], ["B"], ["B", "Aula"]]);
});

test("filhosDe: pastas primeiro, depois ordem, depois nome", () => {
  const lista = [
    m("1", null, "arquivo", "b.pdf", { ordem: 1 }), m("2", null, "pasta", "Z"), m("3", null, "arquivo", "a.pdf", { ordem: 1 }),
    m("4", null, "link", "primeiro", { ordem: 0 }),
  ];
  assert.deepEqual(filhosDe(lista, null).map((x) => x.id), ["2", "4", "3", "1"]);
});

test("idsDescendentes inclui o próprio e toda a subárvore", () => {
  assert.deepEqual([...idsDescendentes(ARV, "mod1")].sort(), ["arq1", "arq2", "aula1", "mod1"]);
});

test("podeMover: não cria ciclo, nem move para si, nem para arquivo", () => {
  assert.equal(podeMover(ARV, "mod1", "aula1"), false);
  assert.equal(podeMover(ARV, "mod1", "mod1"), false);
  assert.equal(podeMover(ARV, "arq1", "arq2"), false);
  assert.equal(podeMover(ARV, "arq1", null), true);
  assert.equal(podeMover(ARV, "solto", "aula1"), true);
});

test("caminhoDe: da raiz até a pasta", () => {
  assert.deepEqual(caminhoDe(ARV, "aula1").map((x) => x.nome), ["Módulo 1", "Aula 1"]);
  assert.deepEqual(caminhoDe(ARV, null), []);
});

test("proximaOrdem", () => {
  assert.equal(proximaOrdem([], null), 0);
  assert.equal(proximaOrdem([m("1", null, "pasta", "a", { ordem: 4 })], null), 5);
});

test("tamanhos somam só arquivos", () => {
  assert.equal(tamanhoDoCurso(ARV), 1510);
  assert.equal(tamanhoDaPasta(ARV, "mod1"), 1500);
});

test("fracaoDoR2 e formatarTamanhoGrande", () => {
  assert.equal(fracaoDoR2(5 * 1024 ** 3), 0.5);
  assert.equal(fracaoDoR2(50 * 1024 ** 3), 1);
  assert.equal(formatarTamanhoGrande(500), "500 B");
  assert.equal(formatarTamanhoGrande(1536), "1,5 KB");
  assert.equal(formatarTamanhoGrande(5 * 1024 * 1024), "5,0 MB");
  assert.equal(formatarTamanhoGrande(2.5 * 1024 ** 3), "2,50 GB");
});

test("nomeUnico acrescenta (2) antes da extensão", () => {
  const usados = new Set<string>();
  assert.equal(nomeUnico(usados, "a.pdf"), "a.pdf");
  assert.equal(nomeUnico(usados, "a.pdf"), "a (2).pdf");
  assert.equal(nomeUnico(usados, "a.pdf"), "a (3).pdf");
  assert.equal(nomeUnico(usados, "Pasta"), "Pasta");
  assert.equal(nomeUnico(usados, "Pasta"), "Pasta (2)");
});

test("tipoDePrevia", () => {
  assert.equal(tipoDePrevia("a.PDF"), "pdf");
  assert.equal(tipoDePrevia("a.png"), "imagem");
  assert.equal(tipoDePrevia("a.mp4"), "video");
  assert.equal(tipoDePrevia("a.mp3"), "audio");
  assert.equal(tipoDePrevia("a.md"), "texto");
  assert.equal(tipoDePrevia("a.csv"), "texto");
  assert.equal(tipoDePrevia("a.zip"), "zip");
  assert.equal(tipoDePrevia("a.docx"), "nenhum");
  assert.equal(tipoDePrevia("semextensao"), "nenhum");
});
