-- Teste do saldo real. Rodar: node tools/migracao/... (conexao.mjs) ou editor SQL do Supabase.
-- Cada bloco termina com RAISE EXCEPTION: tudo é desfeito e o resultado vem no erro ("RESULTADO 1:true ...").
-- Usa uma conta Meta real ligada a cliente só como suporte (nada fica gravado).

-- BLOCO 1: gravação e positivo_em
DO $t$
DECLARE
    c UUID; res TEXT := ''; p1 TIMESTAMPTZ; l RECORD;
BEGIN
    SELECT id INTO c FROM public.relatorios_contas WHERE plataforma = 'meta' AND ativa AND cliente_id IS NOT NULL LIMIT 1;
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 150, 'BRL', 'ok');
    SELECT * INTO l FROM public.saldo_leituras WHERE conta = c;
    res := res || '1:' || (l.saldo = 150 AND l.positivo_em IS NOT NULL) || ' ';
    p1 := l.positivo_em;
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 0, 'BRL', 'ok');
    SELECT * INTO l FROM public.saldo_leituras WHERE conta = c;
    res := res || '2:' || (l.saldo = 0 AND l.positivo_em = p1) || ' ';   -- zerou: mantém o último instante positivo
    PERFORM public.saldo_leitura_gravar(c, 'cartao', NULL, 'BRL', 'pendente');
    SELECT * INTO l FROM public.saldo_leituras WHERE conta = c;
    res := res || '3:' || (l.saldo IS NULL AND l.pagamento = 'pendente' AND l.positivo_em = p1) || ' ';
    PERFORM public.saldo_leitura_erro(c, 'token expirou');
    SELECT * INTO l FROM public.saldo_leituras WHERE conta = c;
    res := res || '4:' || (l.erro = 'token expirou') || ' ';
    RAISE EXCEPTION 'RESULTADO % (esperado 1:true 2:true 3:true 4:true)', res;
END $t$;

-- BLOCO 2: view prefere leitura fresca (conta Meta real com saldo_ads ativo em BRL, não pausado)
DO $t$
DECLARE
    s UUID; c UUID; res TEXT := ''; v RECORD;
BEGIN
    SELECT sa.id, rc.id INTO s, c
    FROM public.saldo_ads sa
    JOIN public.saldo_ads_estimado_view e ON e.id = sa.id
    JOIN public.relatorios_contas rc ON rc.cliente_id = sa.cliente_id AND rc.plataforma = 'meta' AND rc.ativa
    WHERE lower(sa.plataformas[1]) = 'meta' AND e.moeda = 'BRL' AND e.status_alerta NOT IN ('pausado','inativo')
    LIMIT 1;
    DELETE FROM public.saldo_leituras WHERE conta = c;   -- a rotina real pode já ter lido esta conta; desfeito no fim
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '1:' || (v.origem = 'estimado') || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 150, 'BRL', 'ok');
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '2:' || (v.origem = 'real' AND v.saldo_atual_estimado = 150 AND v.status_alerta = 'alerta') || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 0, 'BRL', 'ok');
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '3:' || (v.status_alerta = 'zerado') || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 5000, 'BRL', 'ok');
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '4:' || (v.status_alerta = 'ok') || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'cartao', NULL, 'BRL', 'pendente');
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '5:' || (v.status_alerta = 'pagamento' AND v.leitura_tipo = 'cartao' AND v.pagamento = 'pendente') || ' ';   -- cartão: estado, sem saldo
    UPDATE public.saldo_leituras SET lido_em = now() - interval '3 hours' WHERE conta = c;
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '6:' || (v.origem = 'estimado') || ' ';   -- leitura velha: volta à estimativa
    RAISE EXCEPTION 'RESULTADO % (esperado 1..6 true)', res;
END $t$;

-- BLOCO 3: alertas reais (mesma conta de suporte do bloco 2)
DO $t$
DECLARE
    s UUID; c UUID; res TEXT := ''; n INT; m TEXT; ciclo TEXT;
BEGIN
    SELECT sa.id, rc.id INTO s, c
    FROM public.saldo_ads sa
    JOIN public.saldo_ads_estimado_view e ON e.id = sa.id
    JOIN public.relatorios_contas rc ON rc.cliente_id = sa.cliente_id AND rc.plataforma = 'meta' AND rc.ativa
    WHERE lower(sa.plataformas[1]) = 'meta' AND e.moeda = 'BRL' AND e.status_alerta NOT IN ('pausado','inativo') LIMIT 1;
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 150, 'BRL', 'ok');
    SELECT count(*), max(p.mensagem), max(p.ciclo) INTO n, m, ciclo FROM public.alertas_saldo_real_pendentes(ARRAY['baixo']) p WHERE p.saldo_ads_id = s;
    res := res || '1:' || (n = 1 AND m LIKE '%SALDO BAIXO%' AND m LIKE '%150,00%') || ' ';
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['esgotado','pagamento']) p WHERE p.saldo_ads_id = s;
    res := res || '2:' || (n = 0) || ' ';                        -- filtro por tipo
    PERFORM public.alertas_saldo_real_marcar(s, 'baixo', ciclo, m);
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['baixo']) p WHERE p.saldo_ads_id = s;
    res := res || '3:' || (n = 0) || ' ';                        -- marcado: não repete no ciclo
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 0, 'BRL', 'ok');
    SELECT count(*), max(p.mensagem), max(p.ciclo) INTO n, m, ciclo FROM public.alertas_saldo_real_pendentes(ARRAY['esgotado']) p WHERE p.saldo_ads_id = s;
    res := res || '4:' || (n = 1 AND m LIKE '%ESGOTADO%') || ' ';
    PERFORM public.alertas_saldo_real_marcar(s, 'esgotado', ciclo, m);
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 500, 'BRL', 'ok');   -- recarga: novo positivo_em
    UPDATE public.saldo_leituras SET positivo_em = now() + interval '1 second' WHERE conta = c;   -- now() é fixo na transação: simula o tempo passando
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 0, 'BRL', 'ok');     -- zerou de novo
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['esgotado']) p WHERE p.saldo_ads_id = s;
    res := res || '5:' || (n = 1) || ' ';                        -- ciclo novo: avisa de novo
    PERFORM public.saldo_leitura_gravar(c, 'cartao', NULL, 'BRL', 'pendente');
    SELECT count(*), max(p.mensagem) INTO n, m FROM public.alertas_saldo_real_pendentes(ARRAY['pagamento']) p WHERE p.saldo_ads_id = s;
    res := res || '6:' || (n = 1 AND m LIKE '%FALHA DE PAGAMENTO%') || ' ';
    SELECT count(*) INTO n FROM public.alertas_saldo_pendentes() p WHERE p.saldo_ads_id = s;
    res := res || '7:' || (n = 0) || ' ';                        -- RPC antiga ignora conta com leitura real
    RAISE EXCEPTION 'RESULTADO % (esperado 1..7 true)', res;
END $t$;

-- BLOCO 4: falha de pagamento some sozinha ao voltar a ok, dispensa vale só para a falha atual, falha nova alerta de novo
DO $t$
DECLARE
    s UUID; c UUID; res TEXT := ''; n INT; m TEXT; ciclo TEXT; v RECORD;
BEGIN
    SELECT sa.id, rc.id INTO s, c
    FROM public.saldo_ads sa
    JOIN public.saldo_ads_estimado_view e ON e.id = sa.id
    JOIN public.relatorios_contas rc ON rc.cliente_id = sa.cliente_id AND rc.plataforma = 'meta' AND rc.ativa
    WHERE lower(sa.plataformas[1]) = 'meta' AND e.moeda = 'BRL' AND e.status_alerta NOT IN ('pausado','inativo') LIMIT 1;
    UPDATE public.saldo_ads SET alerta_dispensado_em = NULL WHERE id = s;
    DELETE FROM public.alertas_saldo_real_enviados WHERE saldo_ads_id = s;
    PERFORM public.saldo_leitura_gravar(c, 'cartao', NULL, 'BRL', 'ok');
    UPDATE public.saldo_leituras SET pagamento_ok_em = now() - interval '10 minutes' WHERE conta = c;   -- now() é fixo na transação: simula o tempo passando
    PERFORM public.saldo_leitura_gravar(c, 'cartao', NULL, 'BRL', 'pendente');
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '1:' || (v.status_alerta = 'pagamento' AND NOT v.alerta_dispensado) || ' ';
    SELECT count(*), max(p.ciclo) INTO n, ciclo FROM public.alertas_saldo_real_pendentes(ARRAY['pagamento']) p WHERE p.saldo_ads_id = s;
    res := res || '2:' || (n = 1) || ' ';
    PERFORM public.alertas_saldo_real_marcar(s, 'pagamento', ciclo, 'x');
    UPDATE public.saldo_ads SET alerta_dispensado_em = now() WHERE id = s;                      -- "Dispensar alerta" na linha do cartão
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '3:' || (v.status_alerta = 'pagamento' AND v.alerta_dispensado) || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'cartao', NULL, 'BRL', 'ok');                        -- resolveu na Meta
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '4:' || (v.status_alerta <> 'pagamento' AND NOT v.alerta_dispensado) || ' ';  -- alerta some sozinho
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['pagamento']) p WHERE p.saldo_ads_id = s;
    res := res || '5:' || (n = 0) || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'cartao', NULL, 'BRL', 'pendente');                  -- falha nova, mesmo dia
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '6:' || (v.status_alerta = 'pagamento' AND NOT v.alerta_dispensado) || ' ';   -- dispensa antiga não vale
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['pagamento']) p WHERE p.saldo_ads_id = s;
    res := res || '7:' || (n = 1) || ' ';                                                        -- WhatsApp avisa de novo
    RAISE EXCEPTION 'RESULTADO % (esperado 1..7 true)', res;
END $t$;

-- BLOCO 5: aviso imediato ao cair abaixo de R$ 200 (baixo_agora) e rotina diária com saldo atual
DO $t$
DECLARE
    s UUID; c UUID; res TEXT := ''; n INT; m TEXT; ciclo TEXT; v RECORD;
BEGIN
    SELECT sa.id, rc.id INTO s, c
    FROM public.saldo_ads sa
    JOIN public.saldo_ads_estimado_view e ON e.id = sa.id
    JOIN public.relatorios_contas rc ON rc.cliente_id = sa.cliente_id AND rc.plataforma = 'meta' AND rc.ativa
    WHERE lower(sa.plataformas[1]) = 'meta' AND e.moeda = 'BRL' AND e.status_alerta NOT IN ('pausado','inativo') LIMIT 1;
    UPDATE public.saldo_ads SET alerta_dispensado_em = NULL WHERE id = s;
    DELETE FROM public.alertas_saldo_real_enviados WHERE saldo_ads_id = s;
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 500, 'BRL', 'ok');
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['baixo','baixo_agora']) p WHERE p.saldo_ads_id = s;
    res := res || '1:' || (n = 0) || ' ';                        -- acima de R$ 200: nada
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 150, 'BRL', 'ok');   -- cruzou
    SELECT count(*), max(p.mensagem), max(p.ciclo) INTO n, m, ciclo FROM public.alertas_saldo_real_pendentes(ARRAY['baixo_agora']) p WHERE p.saldo_ads_id = s;
    res := res || '2:' || (n = 1 AND m LIKE '%SALDO BAIXO%' AND m LIKE '%abaixou de R$ 200%' AND m LIKE '%150,00%' AND m NOT LIKE '%Principal%') || ' ';
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['baixo']) p WHERE p.saldo_ads_id = s;
    res := res || '3:' || (n = 0) || ' ';                        -- acabou de cruzar: a rotina diária espera o aviso imediato
    PERFORM public.alertas_saldo_real_marcar(s, 'baixo_agora', ciclo, m);
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 120, 'BRL', 'ok');   -- segue caindo no mesmo ciclo
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['baixo_agora']) p WHERE p.saldo_ads_id = s;
    res := res || '4:' || (n = 0) || ' ';                        -- não repete
    UPDATE public.saldo_leituras SET ok_em = now() - interval '1 hour' WHERE conta = c;   -- simula o tempo passando
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['baixo']) p WHERE p.saldo_ads_id = s;
    res := res || '5:' || (n = 0) || ' ';                        -- imediato saiu há menos de 12 h: sem diário
    UPDATE public.alertas_saldo_real_enviados SET enviado_em = now() - interval '13 hours' WHERE saldo_ads_id = s AND tipo = 'baixo_agora';
    SELECT count(*), max(p.mensagem) INTO n, m FROM public.alertas_saldo_real_pendentes(ARRAY['baixo']) p WHERE p.saldo_ads_id = s;
    res := res || '6:' || (n = 1 AND m LIKE '%Saldo atual lido do%' AND m LIKE '%120,00%' AND m LIKE '%Segue abaixo de R$ 200%') || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 500, 'BRL', 'ok');   -- recarga
    UPDATE public.saldo_leituras SET ok_em = now() + interval '1 second' WHERE conta = c;   -- now() é fixo na transação: simula o tempo passando
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 150, 'BRL', 'ok');   -- caiu de novo
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['baixo_agora']) p WHERE p.saldo_ads_id = s;
    res := res || '7:' || (n = 1) || ' ';                        -- ciclo novo: avisa de novo
    UPDATE public.saldo_ads SET alerta_dispensado_em = now() WHERE id = s;
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['baixo','baixo_agora','esgotado','pagamento']) p WHERE p.saldo_ads_id = s;
    res := res || '8:' || (v.alerta_dispensado AND n = 0) || ' ';   -- dispensado: nenhum aviso
    RAISE EXCEPTION 'RESULTADO % (esperado 1..8 true)', res;
END $t$;

-- BLOCO 6: conta Google (mesmo caminho do script do Google Ads): view casa por cliente + plataforma Google e os alertas valem igual
-- Usa um saldo_ads real em BRL, vira a plataforma dele para Google e cria a conta Google de teste; tudo é desfeito.
DO $t$
DECLARE
    s UUID; cli UUID; c UUID; res TEXT := ''; n INT; m TEXT; ciclo TEXT; v RECORD;
BEGIN
    SELECT sa.id, sa.cliente_id INTO s, cli
    FROM public.saldo_ads sa
    JOIN public.saldo_ads_estimado_view e ON e.id = sa.id
    WHERE e.moeda = 'BRL' AND e.status_alerta NOT IN ('pausado','inativo')
      AND NOT EXISTS (SELECT 1 FROM public.relatorios_contas r WHERE r.cliente_id = sa.cliente_id AND r.plataforma = 'google')
    LIMIT 1;
    UPDATE public.saldo_ads SET plataformas = ARRAY['Google'], alerta_dispensado_em = NULL WHERE id = s;
    INSERT INTO public.relatorios_contas (cliente_id, plataforma, conta_id, conta_nome) VALUES (cli, 'google', '0000000001', 'TESTE bloco 6') RETURNING id INTO c;
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '1:' || (v.origem = 'estimado') || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 150, 'BRL', 'ok');
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '2:' || (v.origem = 'real' AND v.saldo_atual_estimado = 150 AND v.status_alerta = 'alerta') || ' ';
    SELECT count(*), max(p.mensagem), max(p.ciclo) INTO n, m, ciclo FROM public.alertas_saldo_real_pendentes(ARRAY['baixo_agora']) p WHERE p.saldo_ads_id = s;
    res := res || '3:' || (n = 1 AND m LIKE '%SALDO BAIXO%' AND m LIKE '%150,00%') || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 0, 'BRL', 'ok');
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['esgotado']) p WHERE p.saldo_ads_id = s;
    res := res || '4:' || (n = 1) || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'cartao', NULL, 'BRL', 'pendente');
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['pagamento']) p WHERE p.saldo_ads_id = s;
    res := res || '5:' || (v.status_alerta = 'pagamento' AND n = 1) || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 5000, 'USD', 'ok');   -- moeda da conta Google converte pela cotação
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '6:' || (v.origem = 'real' AND v.status_alerta = 'ok') || ' ';
    RAISE EXCEPTION 'RESULTADO % (esperado 1..6 true)', res;
END $t$;
