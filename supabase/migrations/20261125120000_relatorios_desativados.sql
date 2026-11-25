-- Cliente desativado para relatórios: continua na lista (no fim), não entra no "Gerar" nem trava a geração dos outros.
alter table public.relatorios_ocultos drop constraint if exists relatorios_ocultos_tipo_check;
alter table public.relatorios_ocultos add constraint relatorios_ocultos_tipo_check check (tipo in ('cliente','agencia','desativado'));
