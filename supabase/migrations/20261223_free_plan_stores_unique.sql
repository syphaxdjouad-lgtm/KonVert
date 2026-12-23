-- ──────────────────────────────────────────────────────────────────────────
-- Migration 2026-12-23 — plan gratuit, boutique unique, droits des quotas
-- ──────────────────────────────────────────────────────────────────────────
-- Idempotente. À passer après 20261206_users_column_privileges.sql.

begin;

-- 1. Plan 'free' autorisé, et donné par défaut aux nouveaux comptes. Les
--    contraintes d'origine peuvent porter un autre nom : on les retrouve par
--    leur contenu.
do $$
declare c record;
begin
  for c in
    select conrelid::regclass as t, conname from pg_constraint
    where conrelid in ('public.users'::regclass, 'public.subscriptions'::regclass)
      and contype = 'c' and pg_get_constraintdef(oid) like '%plan = ANY%'
  loop
    execute format('alter table %s drop constraint %I', c.t, c.conname);
  end loop;
end $$;
alter table public.users
  add constraint users_plan_check check (plan in ('free','starter','pro','agency'));
alter table public.subscriptions
  add constraint subscriptions_plan_check check (plan in ('free','starter','pro','agency'));
alter table public.users alter column plan set default 'free';
alter table public.subscriptions alter column plan set default 'free';

-- 2. Une boutique par compte et par URL : cible du `on conflict` des routes de
--    connexion (Shopify, WooCommerce, YouCan). Échoue s'il reste des doublons.
create unique index if not exists stores_user_id_store_url_key
  on public.stores (user_id, store_url);

-- 3. Fonctions de quota réservées au serveur.
revoke execute on function public.check_and_increment_quota(uuid) from public, anon, authenticated;
revoke execute on function public.decrement_quota(uuid) from public, anon, authenticated;
grant execute on function public.check_and_increment_quota(uuid) to service_role;
grant execute on function public.decrement_quota(uuid) to service_role;

commit;
