-- ═══════════════════════════════════════════════════════════════════
-- pages.published_id : bigint → text
--
-- YouCan renvoie des identifiants de page textuels : l'écriture dans une
-- colonne bigint échouait, la page restait en brouillon et chaque
-- republication créait un doublon côté YouCan.
--
-- Sans perte : chaque bigint existant devient sa représentation décimale
-- ('123'), NULL reste NULL.
-- Rétrocompatible : le code tolère les deux types (Number() côté
-- Shopify/WooCommerce, String() côté YouCan), il peut donc être déployé
-- avant ou après cette migration. Les routes écrivent l'id en chaîne,
-- que PostgREST convertit aussi vers bigint tant que la migration n'est pas passée.
--
-- Retour arrière (seulement si aucune valeur non numérique n'a été écrite) :
--   alter table public.pages alter column published_id type bigint
--     using published_id::bigint;
--
-- NON APPLIQUÉE : à lancer par le founder (SQL editor Supabase).
-- ═══════════════════════════════════════════════════════════════════

alter table public.pages
  alter column published_id type text using published_id::text;
