-- Alerta antigo (contas estimadas): nunca exibir a operação "Principal" no título.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.alertas_saldo_pendentes'::regproc);
  if position($q$c.operacao_nome <> ''$q$ in d) > 0 and position($q$c.operacao_nome <> 'Principal'$q$ in d) = 0 then
    d := replace(d, $q$c.operacao_nome <> ''$q$, $q$c.operacao_nome <> '' AND c.operacao_nome <> 'Principal'$q$);
    execute d;
  end if;
end $$;
