-- ──────────────────────────────────────────────────────────────────────────
-- Migration 2026-12-04 — Bucket Supabase Storage PRIVÉ pour le thème Shopify
-- "Konvert CRO" du Store Builder.
-- ──────────────────────────────────────────────────────────────────────────
-- Contenu : konvert-cro/latest.zip (dernière version) + konvert-cro/<sha>.zip
-- (historique), publiés par la CI du repo konvert-dawn
-- (.github/workflows/release-zip.yml) avec la clé service role.
--
-- Privé : aucune policy sur storage.objects pour ce bucket. Seul le service
-- role (qui contourne la RLS) lit et écrit. À l'install, la route
-- /api/shopify/store-builder/install génère une URL signée de 10 minutes
-- que Shopify utilise pour télécharger le zip.
--
-- Idempotente : rejouable sans erreur. NE PAS appliquer automatiquement —
-- tâche manuelle (SQL editor Supabase ou `supabase db push`).
-- ──────────────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'store-builder-themes',
  'store-builder-themes',
  false,
  52428800,  -- 50 MB (un thème Dawn zippé pèse quelques Mo)
  array['application/zip', 'application/x-zip-compressed', 'application/octet-stream']
)
on conflict (id) do update
set
  public              = excluded.public,
  file_size_limit     = excluded.file_size_limit,
  allowed_mime_types  = excluded.allowed_mime_types;

-- Filet : si une policy avait été créée à la main sur ce bucket, on la
-- retire pour garantir qu'aucun rôle anon/authenticated n'y accède.
drop policy if exists "store-builder-themes: public read" on storage.objects;
drop policy if exists "store-builder-themes: authenticated read" on storage.objects;
