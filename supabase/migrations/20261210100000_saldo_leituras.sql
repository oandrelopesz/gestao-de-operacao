-- Saldo real: última leitura de saldo por conta de anúncio (spec 2026-12-10-saldo-real-design.md). Idempotente.
create table if not exists public.saldo_leituras (
  conta uuid primary key references public.relatorios_contas(id) on delete cascade,
  tipo text not null check (tipo in ('prepago','cartao','orcamento_total')),
  saldo numeric,                                   -- na moeda da conta; nulo no cartão
  moeda text not null default 'BRL',
  pagamento text not null default 'ok' check (pagamento in ('ok','pendente','graca','desativada')),
  lido_em timestamptz not null default now(),
  positivo_em timestamptz,                         -- último instante com saldo > 0 (chave do ciclo do alerta "esgotado")
  erro text
);
alter table public.saldo_leituras enable row level security;
drop policy if exists so_andre on public.saldo_leituras;
create policy so_andre on public.saldo_leituras as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.saldo_leituras from anon;

create or replace function public.saldo_leitura_gravar(p_conta uuid, p_tipo text, p_saldo numeric, p_moeda text, p_pagamento text)
returns void language sql security definer set search_path = public as $$
  insert into public.saldo_leituras (conta, tipo, saldo, moeda, pagamento, lido_em, positivo_em, erro)
  values (p_conta, p_tipo, p_saldo, coalesce(p_moeda, 'BRL'), p_pagamento, now(), case when p_saldo > 0 then now() end, null)
  on conflict (conta) do update set tipo = excluded.tipo, saldo = excluded.saldo, moeda = excluded.moeda,
    pagamento = excluded.pagamento, lido_em = now(), erro = null,
    positivo_em = case when excluded.saldo > 0 then now() else public.saldo_leituras.positivo_em end;
$$;
-- ponytail: erro só marca conta que já tem leitura; conta nunca lida fica sem linha e o erro vai na resposta da função.
create or replace function public.saldo_leitura_erro(p_conta uuid, p_erro text)
returns void language sql security definer set search_path = public as $$
  update public.saldo_leituras set erro = left(p_erro, 300) where conta = p_conta;
$$;
revoke all on function public.saldo_leitura_gravar(uuid, text, numeric, text, text) from public, anon, authenticated;
revoke all on function public.saldo_leitura_erro(uuid, text) from public, anon, authenticated;

-- a aba Saldo atualiza sozinha quando chega leitura nova
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'saldo_leituras') then
    alter publication supabase_realtime add table public.saldo_leituras;
  end if;
end $$;
