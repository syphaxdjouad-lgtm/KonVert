-- ──────────────────────────────────────────────────────────────────────────
-- Migration 2026-12-23 — création d'espace réservée au plan Agency, compteurs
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

commit;
