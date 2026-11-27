// node --test tools/vault-agent/vault-agent.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { acharPasta, gravar } from "./vault-agent.mjs";

const montar = () => {
  const v = mkdtempSync(join(tmpdir(), "vault-"));
  const c = join(v, "01 Clientes", "Cli");
  mkdirSync(join(c, "Relatorios"), { recursive: true });
  writeFileSync(join(c, "Cli.md"), "---\naliases: [Cli, Clínica X]\natualizado_em: 2020-01-01\n---\n### Relatórios\n- Nenhum relatório registrado\n\n### Agência\n- [[Alt]]\n");
  writeFileSync(join(c, "Relatorios", "2026-11-10 Relatório Meta Ads (Cli).md"), '---\ntipo: relatorio\nplataforma: "Meta Ads"\nperiodo_fim: 2026-11-16\n---\n');
  return v;
};
const g = (o = {}) => ({
  cliente_nome: "Clínica X", plataforma: "Meta Ads", inicio: "2026-11-17", nome: "2026-11-17 Relatório Meta Ads ({{CLIENTE}})",
  conteudo: 'relatorio_anterior: "{{ANTERIOR}}"\n[[{{CLIENTE}}]]\n{{ANTERIOR_LINHA}}\ncorpo\n', ...o,
});

test("grava por alias, liga o anterior, atualiza a central e não sobrescreve", () => {
  const v = montar();
  assert.equal(gravar(v, g()), "gravado");
  const nota = readFileSync(join(v, "01 Clientes", "Cli", "Relatorios", "2026-11-17 Relatório Meta Ads (Cli).md"), "utf8");
  assert.match(nota, /relatorio_anterior: "\[\[2026-11-10 Relatório Meta Ads \(Cli\)\]\]"/);
  assert.match(nota, /Anterior: \[\[2026-11-10/);
  const central = readFileSync(join(v, "01 Clientes", "Cli", "Cli.md"), "utf8");
  assert.match(central, /### Relatórios\n- \[\[2026-11-17 Relatório Meta Ads \(Cli\)\]\]\n/);
  assert.ok(!central.includes("Nenhum relatório") && !central.includes("2020-01-01"));
  assert.equal(gravar(v, g()), "ja_existia");
});

test("acha a pasta por alias entre aspas e sem o (responsável) do nome", () => {
  const v = montar();
  const c = join(v, "01 Clientes", "Dra Ana");
  mkdirSync(c, { recursive: true });
  writeFileSync(join(c, "Dra Ana.md"), '---\naliases: ["Ana Souza", "Dra. Ana"]\n---\n');
  assert.equal(acharPasta(v, "Ana Souza"), "Dra Ana");
  assert.equal(acharPasta(v, "Cli (Fulano)"), "Cli");
  assert.equal(acharPasta(v, "Ana Souza (Fulano)"), "Dra Ana");
  assert.equal(acharPasta(v, "Ana"), null);
});

test("cliente inexistente dá erro claro", () => {
  assert.throws(() => gravar(montar(), g({ cliente_nome: "Zé" })), /não existe no vault/);
});

test("nome com barras não sai da pasta Relatorios", () => {
  const v = montar();
  assert.equal(gravar(v, g({ nome: String.raw`..\..\x/y ({{CLIENTE}})` })), "gravado");
  assert.ok(readFileSync(join(v, "01 Clientes", "Cli", "Relatorios", "..-..-x-y (Cli).md"), "utf8"));
});
