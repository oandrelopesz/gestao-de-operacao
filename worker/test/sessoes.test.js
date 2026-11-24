import test from "node:test";
import assert from "node:assert/strict";
import { lerCookies, mudancas, separar } from "../src/sessoes/main.js";

const jar = [
  ".youtube.com\tTRUE\t/\tTRUE\t9999999999\tLOGIN_INFO\tabc",
  "#HttpOnly_.instagram.com\tTRUE\t/\tTRUE\t9999999999\tsessionid\txyz",
  ".facebook.com\tTRUE\t/\tTRUE\t100\tc_user\t1", // vencido
  ".tiktok.com\tTRUE\t/\tTRUE\t9999999999\tfoo\tbar", // sem cookie de login
].join("\n");

test("separa por rede e detecta login", () => {
  const c = lerCookies(jar);
  assert.equal(separar(c, "youtube", 1000).logado, true);
  assert.equal(separar(c, "instagram", 1000).logado, true);
  assert.match(separar(c, "instagram", 1000).texto, /#HttpOnly_\.instagram\.com/);
  assert.equal(separar(c, "facebook", 1000).logado, false);
  assert.equal(separar(c, "tiktok", 1000).logado, false);
});

test("só avisa em transições", () => {
  const ok = { logado: true, teste: { ok: true } };
  assert.deepEqual(mudancas(null, { youtube: ok }, "L"), []); // primeira leitura
  assert.deepEqual(mudancas({ youtube: ok }, { youtube: ok }, "L"), []); // sem mudança
  assert.match(mudancas({ youtube: ok }, { youtube: { logado: false } }, "L")[0], /CAIU/);
  assert.match(mudancas({ youtube: ok }, { youtube: { logado: true, teste: { ok: false, erro: "x" } } }, "L")[0], /FALHOU/);
  assert.match(mudancas({ youtube: { logado: false } }, { youtube: ok }, "L")[0], /voltou/);
});
