-- ──────────────────────────────────────────────────────────────────────────
-- Migration 2026-12-23 — création d'espace réservée au plan Agency, compteurs,
-- événements Stripe réservés au serveur
-- ──────────────────────────────────────────────────────────────────────────
-- Idempotente. À passer après 20261206_users_column_privileges.sql.

begin;

-- 1. Policy restrictive : elle s'ajoute aux policies existantes, quel que soit
--    leur nom. Lecture, modification et suppression ne changent pas.
drop policy if exists "workspaces: insert requires agency plan" on public.workspaces;
create policy "workspaces: insert requires agency plan" on public.workspaces
  as restrictive for insert
  with check (
    exists (select 1 from public.users u where u.id = auth.uid() and u.plan = 'agency')
  );

-- 2. Compteurs appelés par /api/analytics/track, absents du dépôt jusqu'ici.
--    Une version déjà présente en base n'est pas remplacée.
do $do$
begin
  if to_regprocedure('public.increment_page_views(uuid)') is null then
    create function public.increment_page_views(p_page_id uuid)
    returns void language sql security definer set search_path = '' as $fn$
      update public.pages set views = views + 1 where id = p_page_id;
    $fn$;
  end if;
  if to_regprocedure('public.increment_cta_clicks(uuid)') is null then
    create function public.increment_cta_clicks(p_page_id uuid)
    returns void language sql security definer set search_path = '' as $fn$
      update public.pages set cta_clicks = cta_clicks + 1 where id = p_page_id;
    $fn$;
  end if;
end $do$;
revoke execute on function public.increment_page_views(uuid) from public, anon, authenticated;
revoke execute on function public.increment_cta_clicks(uuid) from public, anon, authenticated;
grant execute on function public.increment_page_views(uuid) to service_role;
grant execute on function public.increment_cta_clicks(uuid) to service_role;

-- 3. Événements Stripe déjà traités : table et nettoyage réservés au serveur
--    (service_role). Le code n'y accède pas autrement.
revoke execute on function public.cleanup_processed_stripe_events() from public, anon, authenticated;
grant execute on function public.cleanup_processed_stripe_events() to service_role;
alter table public.processed_stripe_events enable row level security;
do $do$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'processed_stripe_events'
             and roles && array['public', 'anon', 'authenticated']::name[] loop
    execute format('drop policy %I on public.processed_stripe_events', p.policyname);
  end loop;
end $do$;

commit;
