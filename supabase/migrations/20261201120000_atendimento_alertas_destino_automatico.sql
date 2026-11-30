-- Ligar grupo/contato a um cliente preenche na hora o destino dos alertas abertos dele (01/12/2026).
create or replace function public.atendimento_alertas_preencher_destino() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.atendimento_alertas a set jid = new.jid
  from public.clientes c
  where c.id = new.cliente_id and a.estado = 'aberto' and a.jid is null
    and lower(btrim(a.cliente)) = lower(btrim(c.nome));
  return new;
end $$;

drop trigger if exists atendimento_alertas_destino on public.relatorios_envio_destinos;
create trigger atendimento_alertas_destino after insert or update of jid, cliente_id on public.relatorios_envio_destinos
  for each row execute function public.atendimento_alertas_preencher_destino();

-- Preenche o que já está aberto.
update public.atendimento_alertas a set jid = d.jid
from public.clientes c join public.relatorios_envio_destinos d on d.cliente_id = c.id
where a.estado = 'aberto' and a.jid is null and lower(btrim(a.cliente)) = lower(btrim(c.nome));
