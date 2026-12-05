-- ──────────────────────────────────────────────────────────────────────────
-- Migration 2026-12-06 — public.users : privilèges par colonne + garde-fous
-- ──────────────────────────────────────────────────────────────────────────
-- Idempotente : peut être rejouée sans effet de bord.
--
-- 1. La policy RLS "Users can update own profile" autorise l'UPDATE de sa
--    propre ligne, sans limiter les colonnes. Seule la colonne `name` est
--    réellement éditée par l'utilisateur (settings/actions.ts →
--    updateProfileName, client utilisateur). Toutes les autres écritures
--    sur public.users (webhook Stripe, crons, unsubscribe, deleteAccount)
--    passent par supabaseAdmin (service_role) ou par des fonctions
--    SECURITY DEFINER (check_and_increment_quota / decrement_quota).
--    → on retire l'UPDATE table entière et on ne rend que `name`.
--
-- 2. Défense en profondeur : trigger BEFORE UPDATE qui refuse toute
--    modification d'une colonne autre que `name` quand la requête est
--    exécutée sous les rôles `anon` / `authenticated` (rôles PostgREST du
--    client). service_role et les fonctions SECURITY DEFINER (current_user
--    = owner) ne sont pas concernés.
--
-- 3. Fonctions SECURITY DEFINER appelées uniquement côté serveur via
--    service_role : retrait de l'EXECUTE pour public/anon/authenticated et
--    search_path figé.
-- ──────────────────────────────────────────────────────────────────────────

-- ─── 0. Marqueur d'envoi de l'email de bienvenue ─────────────────────────
-- Posé par le serveur (service_role) via src/lib/email/welcome.ts pour
-- n'envoyer l'email qu'une fois. Non modifiable par le client (cf. §1 et §2).
alter table public.users add column if not exists welcome_sent_at timestamptz;
-- Comptes antérieurs à cette migration : considérés comme déjà accueillis.
update public.users
  set welcome_sent_at = created_at
  where welcome_sent_at is null and created_at < '2026-12-06';

-- ─── 1. Privilèges colonne sur public.users ──────────────────────────────
-- REVOKE UPDATE au niveau table retire aussi les privilèges colonne
-- existants ; on ne ré-accorde que `name`.
revoke update on public.users from anon, authenticated;
grant update (name) on public.users to authenticated;

-- ─── 2. Trigger garde-fou ────────────────────────────────────────────────
create or replace function public.users_guard_protected_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- current_user vaut 'anon' / 'authenticated' pour les requêtes du client
  -- (PostgREST). Il vaut 'service_role' pour supabaseAdmin et le owner
  -- (postgres) dans une fonction SECURITY DEFINER : ces chemins restent libres.
  if current_user in ('anon', 'authenticated') then
    if (to_jsonb(new) - 'name') is distinct from (to_jsonb(old) - 'name') then
      raise exception 'users: only the name column can be updated by the client'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.users_guard_protected_columns() from public, anon, authenticated;

drop trigger if exists users_guard_protected_columns on public.users;
create trigger users_guard_protected_columns
  before update on public.users
  for each row execute function public.users_guard_protected_columns();

-- ─── 3. Fonctions SECURITY DEFINER réservées au serveur ──────────────────
-- increment_ab_* : appelées par /api/ab via supabaseAdmin uniquement.
-- increment_page_views / increment_cta_clicks : appelées par
-- /api/analytics/track via supabaseAdmin uniquement.
-- Certaines peuvent ne pas exister selon l'historique de la base : on
-- vérifie avant d'agir pour rester idempotent.
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.increment_ab_vues(uuid)',
    'public.increment_ab_clics(uuid)',
    'public.increment_ab_conversions(uuid)',
    'public.increment_page_views(uuid)',
    'public.increment_cta_clicks(uuid)'
  ]
  loop
    if to_regprocedure(fn) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', fn);
      execute format('grant execute on function %s to service_role', fn);
      execute format('alter function %s set search_path = %L', fn, '');
    end if;
  end loop;
end;
$$;

-- check_and_increment_quota / decrement_quota : les corps référencent déjà
-- public.users en nom qualifié (now/date_trunc/greatest viennent de
-- pg_catalog, toujours résolu) → un search_path vide est sans risque.
alter function public.check_and_increment_quota(uuid) set search_path = '';
alter function public.decrement_quota(uuid) set search_path = '';
