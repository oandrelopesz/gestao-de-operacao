-- Checklist de próximos passos (aba /checklist): templates, passos padrão e um checklist por cliente em onboarding.
-- checklists some 30 dias depois da última atualização (rotina diária). Idempotente.
create table if not exists public.checklist_passos_padrao (
  id uuid primary key default gen_random_uuid(),
  parte text not null check (parte in ('nossa', 'cliente')),
  texto text not null,
  drive boolean not null default false,
  criado_em timestamptz not null default now(),
  unique (parte, texto)
);

create table if not exists public.checklist_templates (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  passos jsonb not null default '[]',   -- [{parte:'nossa'|'cliente', texto, drive}]
  ordem int not null default 100,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.checklists (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null unique references public.clientes(id) on delete cascade,
  aguia boolean not null default true,
  titulo_nossa text not null,
  titulo_cliente text not null,
  passos jsonb not null default '[]',   -- [{id, parte, texto, prazo, concluido, drive, link}]
  enviado_em timestamptz,
  atualizado_em timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['checklist_templates','checklists','checklist_passos_padrao'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists so_andre on public.%I', t);
    execute format($p$create policy so_andre on public.%I as permissive for all to authenticated
      using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
      with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')$p$, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

create or replace function public.checklists_limpar() returns void language sql security definer set search_path = public as $$
  delete from public.checklists where atualizado_em < now() - interval '30 days';
$$;
revoke all on function public.checklists_limpar() from public, anon, authenticated;
select cron.schedule('checklists-limpar', '50 3 * * *', $$select public.checklists_limpar()$$);

-- Templates e passos padrão iniciais: cada passo diz em quais plataformas entra; o template junta os passos das plataformas dele.
-- Uma instrução só (CTE com insert): os 15 passos viram passos padrão e montam os 5 templates.
with passos(ordem, parte, texto, drive, plats) as (values
  (1,  'nossa',   'Criar e enviar o planejamento estratégico do projeto.', false, '{meta,google,tiktok}'::text[]),
  (2,  'nossa',   'Configurar o Pixel da Meta e os eventos de conversão.', false, '{meta}'),
  (3,  'nossa',   'Configurar as conversões do Google Ads e o Google Tag Manager.', false, '{google}'),
  (4,  'nossa',   'Documento de otimização do perfil no Google Meu Negócio.', false, '{google}'),
  (5,  'nossa',   'Otimização da landing page.', false, '{meta,google,tiktok}'),
  (6,  'nossa',   'Configurar o Pixel do TikTok e os eventos de conversão.', false, '{tiktok}'),
  (7,  'nossa',   'Produzir os criativos e enviar para aprovação.', false, '{meta,tiktok}'),
  (8,  'nossa',   'Campanhas ativas no Meta Ads.', false, '{meta}'),
  (9,  'nossa',   'Campanhas ativas no Google Ads.', false, '{google}'),
  (10, 'nossa',   'Campanhas ativas no TikTok Ads.', false, '{tiktok}'),
  (11, 'cliente', 'Conceder à nossa equipe acesso ao Gerenciador de Negócios, à página do Facebook e ao Instagram.', false, '{meta}'),
  (12, 'cliente', 'Conceder à nossa equipe acesso à conta do Google Ads, ao Google Meu Negócio e à landing page.', false, '{google}'),
  (13, 'cliente', 'Conceder à nossa equipe acesso ao TikTok Business Center e à conta do TikTok.', false, '{tiktok}'),
  (14, 'cliente', 'Cadastrar a forma de pagamento nas contas de anúncio.', false, '{meta,google,tiktok}'),
  (15, 'cliente', 'Enviar os materiais disponíveis, como fotos profissionais, vídeos, depoimentos e logomarca, por meio da pasta compartilhada do Google Drive.', true, '{meta,google,tiktok}')
), templates(ordem, nome, plats) as (values
  (1, 'Meta', '{meta}'::text[]),
  (2, 'Google', '{google}'),
  (3, 'Meta + Google', '{meta,google}'),
  (4, 'Meta + TikTok', '{meta,tiktok}'),
  (5, 'Meta + Google + TikTok', '{meta,google,tiktok}')
), padroes as (
  insert into public.checklist_passos_padrao (parte, texto, drive)
  select parte, texto, drive from passos order by ordem
  on conflict (parte, texto) do nothing
)
insert into public.checklist_templates (nome, ordem, passos)
select t.nome, t.ordem, jsonb_agg(jsonb_build_object('parte', p.parte, 'texto', p.texto, 'drive', p.drive) order by p.ordem)
from templates t join passos p on p.plats && t.plats
group by t.nome, t.ordem
on conflict (nome) do nothing;
