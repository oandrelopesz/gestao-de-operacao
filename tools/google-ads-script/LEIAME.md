# Google Ads Script dos Relatórios

1. Na conta Google Ads: Ferramentas > Ações em massa > Scripts > novo script.
2. Cole `relatorios.js` e troque `COLE_A_CHAVE_AQUI` pela chave (`RELATORIOS_INGEST_KEY` em `%USERPROFILE%\.gestao\relatorios.env`). Nunca comite a chave.
3. Autorizar, Visualizar, Executar. O log deve mostrar `HTTP 200`.
4. Agendar de hora em hora.
5. A conta aparece sozinha em Relatórios > Configurações do cliente depois do primeiro envio.
