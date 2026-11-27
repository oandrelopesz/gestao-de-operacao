import { test } from "node:test";
import assert from "node:assert/strict";
import { acharElemento, caminhoDoElemento, podeRestaurar, valorRestaurado, type NoDom } from "./estadoF5.ts";

test("valorRestaurado devolve o salvo quando o tipo bate e o padrão quando não bate", () => {
  assert.equal(valorRestaurado(null, "todos"), "todos");
  assert.equal(valorRestaurado('"pausados"', "todos"), "pausados");
  assert.equal(valorRestaurado("true", false), true);
  assert.equal(valorRestaurado("12", 0), 12);
  assert.equal(valorRestaurado("12", "todos"), "todos"); // mudou de tipo depois de uma publicação
  assert.equal(valorRestaurado('"x"', ["a"]).length, 1); // lista no padrão, texto no salvo
  assert.equal(valorRestaurado("{quebrado", "todos"), "todos");
  assert.equal(valorRestaurado('"abc"', null as string | null), "abc"); // padrão null aceita qualquer valor
  assert.equal(valorRestaurado("null", "todos"), "todos");
});

test("valorRestaurado mescla objeto salvo sobre o padrão (campo novo não some)", () => {
  const padrao = { valido: "todos", crm: "todos", colunas: {} as Record<string, string> };
  assert.deepEqual(valorRestaurado('{"valido":"sim"}', padrao), { valido: "sim", crm: "todos", colunas: {} });
});

test("fora de um F5 nada é restaurado", () => {
  assert.equal(podeRestaurar(), false);
});

function no(tag: string, filhos: NoDom[] = []): NoDom {
  const n: NoDom = { tagName: tag.toUpperCase(), parentElement: null, children: filhos };
  for (const f of filhos) f.parentElement = n;
  return n;
}

test("caminhoDoElemento e acharElemento fazem o caminho de ida e volta", () => {
  const coluna2 = no("div");
  const raiz = no("div", [no("header"), no("section", [no("div"), coluna2])]);
  const caminho = caminhoDoElemento(coluna2, raiz);
  assert.equal(caminho, "1.section/1.div");
  assert.equal(acharElemento(raiz, caminho!), coluna2);
  assert.equal(caminhoDoElemento(no("div"), raiz), null); // fora da página (diálogo, menu)
  assert.equal(caminhoDoElemento(raiz, raiz), null);
  // tela ainda carregando: mesmo lugar com outra tag, ou sem o elemento
  assert.equal(acharElemento(no("div", [no("p")]), "0.section/1.div"), null);
  assert.equal(acharElemento(no("div"), "1.section/1.div"), null);
});
