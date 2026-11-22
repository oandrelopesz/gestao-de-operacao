# Lembretes: design

**Data:** 22/11/2026 · **Status:** aprovado pelo André em chat, aguardando revisão deste arquivo

## 1. Objetivo

Uma aba **Lembretes** onde o André cria lembretes pontuais ou recorrentes. Quando o horário chega, um popup em tela cheia trava o uso do sistema até ele confirmar que viu. Exemplo: remédio todo dia às 8h e 20h.

## 2. Comportamento

- **Tipos de recorrência:**
  - pontual (uma vez, em data e hora);
  - todo dia, em um ou mais horários;
  - dias da semana escolhidos (ex.: seg e qui às 10h);
  - dia sim, dia não, a partir de uma data inicial;
  - todo mês, no mesmo dia (ex.: dia 5).
- **Campos:** título (obrigatório), descrição (opcional), tipo, horário(s), dias, data inicial, ativo (liga e desliga sem apagar).
- **Popup:** tela cheia com fundo escurecido. Lista todos os avisos pendentes, cada um com título e descrição, do horário mais antigo para o mais novo. Dois botões:
  - **Entendi:** confirma todos os avisos visíveis de uma vez.
  - **Adiar:** o André escolhe o tempo (5, 10, 15 ou 30 min). O aviso volta a aparecer depois do prazo.
  - Sem Escape e sem clique fora. Não há botão de fechar sem confirmar ou adiar.
- **Horário perdido:** se o horário passar com o sistema fechado, o aviso fica pendente. Ao abrir o sistema, o popup mostra tudo que venceu e não foi confirmado.
- **Vários aparelhos:** a confirmação fica no banco. Confirmar num aparelho some nos outros.
- **Transição:** entrada com fade e leve escala, saída com fade, itens da lista entram em sequência. Respeita `prefers-reduced-motion`.

## 3. Dados

Tabela `lembretes`:
- `id`, `titulo`, `descricao`, `tipo` (`pontual`, `diario`, `semanal`, `dia_sim_dia_nao`, `mensal`), `horarios` (lista de `HH:MM`), `dias_semana` (lista de 0 a 6, usada em `semanal`), `dia_mes` (1 a 31, usado em `mensal`), `data_inicio` (data), `ativo`, `criado_em`.

Tabela `lembrete_avisos` (um registro por disparo):
- `id`, `lembrete_id`, `disparo_em` (timestamp com fuso), `confirmado_em` (nulo até confirmar), `adiado_ate` (nulo ou timestamp).
- Chave única `(lembrete_id, disparo_em)`: impede duplicar o mesmo disparo.

RLS `so_andre` nas duas tabelas, como nas demais.

## 4. Disparo

- O app roda a verificação a cada minuto enquanto estiver aberto, e também ao voltar para a aba.
- A verificação calcula os disparos que venceram desde a última checagem e cria os avisos que faltam (upsert pela chave única).
- Mostra o popup quando há aviso pendente com `disparo_em <= agora` e (`adiado_ate` nulo ou `adiado_ate <= agora`).
- Fuso de referência: America/Sao_Paulo. "Hoje" e os dias da semana são calculados nesse fuso.
- Sem pg_cron nem backend novo: a geração depende de o app estar aberto em algum aparelho. Quando o app abre, a geração recupera o que venceu.

## 5. Lógica pura (testável)

Em `src/lib/lembretes.ts`, sem acesso a banco:
- `disparosEntre(lembrete, inicio, fim)`: lista os horários de disparo de um lembrete num intervalo, respeitando o tipo, a data inicial e os dias.
- `agruparPorHorario(avisos)`: agrupa avisos com o mesmo horário para o popup.
- `avisosVisiveis(avisos, agora)`: filtra pendentes e adiados vencidos.

Testes em `src/lib/lembretes.test.ts`, no mesmo estilo de `dashboard.test.ts`.

## 6. Tela

- Rota `src/routes/_authenticated/lembretes.tsx`, item no menu "Pessoal".
- Lista de lembretes ativos e inativos, com botão de criar, editar, pausar e excluir.
- Formulário com tipo, horários (um ou mais) e dias conforme o tipo.
- Popup montado uma vez no layout autenticado, para aparecer em qualquer aba.

## 7. Riscos

- **Aba escondida:** animações e diálogos podem travar com a aba oculta (ver `_learnings` de diálogos em aba escondida). A verificação roda por timer e também em `visibilitychange`. O popup só anima com a aba visível.
- **Sistema fechado no horário:** o aviso só aparece depois que alguém abrir o sistema. Por isso o padrão é "aparece ao abrir", e não um alerta externo.
- **Duplicação:** dois aparelhos abertos ao mesmo tempo podem tentar criar o mesmo aviso. A chave única resolve.

## 8. Fora do escopo

- Aviso por Telegram, WhatsApp ou notificação do navegador.
- Data final do lembrete e lembretes compartilhados com outras pessoas.
- Lembrete com prazo de adiamento configurável por lembrete (o tempo é escolhido no próprio popup).

## 9. Decisões de implementação

- **Janela de recuperação:** 7 dias. Avisos mais antigos que isso não são recriados nem mostrados. Um lembrete nunca gera aviso de antes da própria criação.
- **Fuso:** Brasília fixo (-03:00), sem horário de verão desde 2019.
- **Dia 31 (mensal):** em meses que não têm esse dia, o lembrete não dispara. Está escrito no formulário.
- **Adiar:** o tempo (5, 10, 15 ou 30 min) é escolhido no próprio popup.
- **Local no menu:** grupo Operação (sidebar clássica) e grupo Hoje (aparências Painel e Editorial), logo depois de Agenda.
- **Tipos gerados:** as tabelas novas ainda não estão nos tipos gerados do Supabase; o acesso usa o mesmo padrão de `useMateriais.ts`.

## 10. Próximo passo

Implementado e testado; publicação na `main` depois dos testes no navegador.
