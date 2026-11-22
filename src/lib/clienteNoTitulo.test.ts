import test from "node:test";
import assert from "node:assert/strict";
import { clientesAoEditarTitulo, clientesNoTitulo } from "./clienteNoTitulo.ts";

// Nomes reais do cadastro (27/10/2026); o id é o próprio nome para o teste ler fácil
const CLIENTES = [
  "Pop Agro", "Dra Amuny Gobato", "Dr Márcio Martins", "Ultraclinic Breves (Felipe Pinheiro)", "Colégio Up One",
  "Colégio Castro Alves", "Futebol Star", "Easy Shop", "Guilherme Garcia", "Guilherme - Guimicell",
  "Virgínia Arruda - E-commerce", "Virginia Arruda - Orações Poderosas", "Dani Arruda", "Super Soft",
  "Frutaria Natural Food", "Construflama", "VDS Laboratório", "Syntropia Lab", "Fisio Gentil", "Avelore",
].map((nome) => ({ id: nome, nome }));
const reconhece = (titulo: string) => clientesNoTitulo(titulo, CLIENTES);

test("nome inteiro, sem acento, sem o Dr/Dra/Colégio do começo e sem espaço", () => {
  assert.deepEqual(reconhece("Corrigir LP Marcio Martins"), ["Dr Márcio Martins"]);
  assert.deepEqual(reconhece("Trackear LP Dra Amuny Gobato"), ["Dra Amuny Gobato"]);
  assert.deepEqual(reconhece("Subir criativos Up One"), ["Colégio Up One"]);
  assert.deepEqual(reconhece("Subir criativos UpOne"), ["Colégio Up One"]);
  assert.deepEqual(reconhece("Mandar ata PopAgro"), ["Pop Agro"]);
  assert.deepEqual(reconhece("SUBIR CAMPANHAS CASTRO ALVES"), ["Colégio Castro Alves"]);
});

test("parte do nome: palavra própria do cliente e o que está entre parênteses", () => {
  assert.deepEqual(reconhece("Reestruturar campanhas Amuny"), ["Dra Amuny Gobato"]);
  assert.deepEqual(reconhece("Nova estratégia Frutaria"), ["Frutaria Natural Food"]);
  assert.deepEqual(reconhece("Estratégia VDS"), ["VDS Laboratório"]);
  assert.deepEqual(reconhece("Subir vídeos Felipe Pinheiro"), ["Ultraclinic Breves (Felipe Pinheiro)"]);
  assert.deepEqual(reconhece("Extrair SEO da FisioGentil"), ["Fisio Gentil"]);
});

test("vários clientes na ordem do título, sem repetir", () => {
  assert.deepEqual(reconhece("Otimizar campanhas Futebol Star e Easy Shop"), ["Futebol Star", "Easy Shop"]);
  assert.deepEqual(reconhece("Relatórios semanais Frutaria, Super Soft e Construflama"), [
    "Frutaria Natural Food", "Super Soft", "Construflama",
  ]);
  assert.deepEqual(reconhece("Construflama: revisar Construflama"), ["Construflama"]);
});

test("a citação mais longa ganha: Guilherme Garcia não puxa o outro Guilherme", () => {
  assert.deepEqual(reconhece("Mudar funil Guilherme Garcia"), ["Guilherme Garcia"]);
  assert.deepEqual(reconhece("Estoque Guimicell"), ["Guilherme - Guimicell"]);
});

test("não reconhece: palavra genérica, nome de dois clientes, pedaço de palavra, nada citado", () => {
  assert.deepEqual(reconhece("Super urgente: revisar contrato"), []);
  assert.deepEqual(reconhece("Fazer formulário de ecommerce"), []);
  assert.deepEqual(reconhece("Estratégia Virginia Arruda"), []);
  assert.deepEqual(reconhece("Revisar lab de testes"), []);
  assert.deepEqual(reconhece("Construflamas"), []);
  assert.deepEqual(reconhece("Carrossel Francisco"), []);
  assert.deepEqual(reconhece(""), []);
});

test("e-commerce no título não puxa a cliente Virgínia E-commerce", () => {
  assert.deepEqual(reconhece("Terminar integrações e-commerce Avelore"), ["Avelore"]);
});

test("começo de palavra própria do nome, com 4 letras ou mais: Grazi é a Graziela Matana", () => {
  const lista = [...CLIENTES, { id: "Graziela Matana", nome: "Graziela Matana" }];
  assert.deepEqual(clientesNoTitulo("Editar vídeos Grazi", lista), ["Graziela Matana"]);
  assert.deepEqual(clientesNoTitulo("Reestruturar campanhas Amun", lista), ["Dra Amuny Gobato"]);
  assert.deepEqual(clientesNoTitulo("Editar vídeos Gra", lista), []); // 3 letras: curto demais
  assert.deepEqual(clientesNoTitulo("Subir vídeos Guil", lista), []); // começo dos dois Guilhermes: não decide
});

test("começo de palavra não rouba nome inteiro de outro cliente nem vale para palavra genérica", () => {
  const lista = [{ id: "Dani Arruda", nome: "Dani Arruda" }, { id: "Daniela Souza", nome: "Daniela Souza" }];
  assert.deepEqual(clientesNoTitulo("Relatório Dani", lista), ["Dani Arruda"]);
  assert.deepEqual(clientesNoTitulo("Relatório Danie", lista), ["Daniela Souza"]);
  assert.deepEqual(clientesNoTitulo("Agendar fisio", [{ id: "F", nome: "Fisioterapia Ativa" }]), []);
});

const LISTA = [...CLIENTES, { id: "Graziela Matana", nome: "Graziela Matana" }];
const editar = (d: Parameters<typeof clientesAoEditarTitulo>[0], antigo: string, novo: string) =>
  clientesAoEditarTitulo(d, antigo, novo, LISTA);

test("editar o título troca o cliente citado: sai o do nome antigo, entra o do novo", () => {
  assert.deepEqual(
    editar({ cliente_id: "Dra Amuny Gobato", clientes_extras: [] }, "Subir criativos Amuny", "Subir criativos Frutaria"),
    { cliente_id: "Frutaria Natural Food", clientes_extras: [] });
  // sem cliente: o título corrigido atribui
  assert.deepEqual(
    editar({ cliente_id: null, clientes_extras: [] }, "Editar vídeos Gaby", "Editar vídeos Graziela Matana"),
    { cliente_id: "Graziela Matana", clientes_extras: [] });
  // vários clientes: só troca o que mudou no título
  assert.deepEqual(
    editar({ cliente_id: "Futebol Star", clientes_extras: ["Easy Shop"] }, "Otimizar Futebol Star e Easy Shop", "Otimizar Futebol Star e Avelore"),
    { cliente_id: "Futebol Star", clientes_extras: ["Avelore"] });
});

test("editar o título mantém o escolhido à mão e não mexe quando não há o que trocar", () => {
  // escolhido à mão (não estava no título antigo) fica, e o citado entra junto
  assert.deepEqual(
    editar({ cliente_id: "Syntropia Lab", clientes_extras: [] }, "Carrossel Francisco", "Carrossel Francisco e Avelore"),
    { cliente_id: "Syntropia Lab", clientes_extras: ["Avelore"] });
  // título novo sem cliente reconhecido: fica como está
  assert.equal(editar({ cliente_id: "Dra Amuny Gobato", clientes_extras: [] }, "Subir criativos Amuny", "Subir criativos"), null);
  // mesmos clientes citados (só corrigiu o texto): fica, mesmo que o André tenha tirado o cliente à mão
  assert.equal(editar({ cliente_id: null, clientes_extras: [] }, "Subir criativs Amuny", "Subir criativos Amuny"), null);
  // Pessoal e agência são escolha à mão
  assert.equal(editar({ cliente_id: null, pessoal: true }, "Comprar presente", "Comprar presente Avelore"), null);
  assert.equal(editar({ cliente_id: null, agencia_id: "effect" }, "Relatórios semanais", "Relatórios semanais Avelore"), null);
  // já tem exatamente o que o título cita
  assert.equal(editar({ cliente_id: "Avelore", clientes_extras: [] }, "Integrar loja", "Integrar loja Avelore"), null);
});
