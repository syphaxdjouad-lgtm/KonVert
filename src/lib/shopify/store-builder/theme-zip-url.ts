// Store Builder — URL du .zip du thème "Konvert CRO" à donner à Shopify.
//
// Shopify télécharge lui-même le zip (`POST /themes.json` avec `src`) : il
// lui faut une URL HTTPS accessible sans header d'auth. Le zip vit dans le
// bucket Supabase Storage PRIVÉ `store-builder-themes` (migration
// 20261204_store_builder_themes_bucket.sql), alimenté par la CI du repo
// `konvert-dawn` (.github/workflows/release-zip.yml) à chaque push sur main.
// Au moment de l'install on signe une URL courte (10 min) de l'objet
// `konvert-cro/latest.zip` avec le client service role.
//
// Ordre de priorité :
//   1. `requested` (zipUrl explicite dans le body de /install) ;
//   2. env KONVERT_THEME_ZIP_URL (fallback manuel, ex. zip hébergé ailleurs) ;
//   3. URL signée Supabase Storage.

export const THEME_BUCKET = 'store-builder-themes'
export const THEME_OBJECT_PATH = 'konvert-cro/latest.zip'
export const THEME_SIGNED_URL_TTL_SECONDS = 600

// Sous-ensemble de `supabase.storage.from(bucket)` utilisé ici — permet de
// tester sans client réel.
export interface ThemeZipStorage {
  createSignedUrl(
    path: string,
    expiresIn: number,
  ): Promise<{ data: { signedUrl: string } | null; error: { message: string } | null }>
}

export type ThemeZipUrlResult =
  | { ok: true; url: string; source: 'request' | 'env' | 'storage' }
  | { ok: false; message: string }

export async function resolveThemeZipUrl(opts: {
  requested?: string
  getStorage: () => ThemeZipStorage
}): Promise<ThemeZipUrlResult> {
  if (opts.requested) return { ok: true, url: opts.requested, source: 'request' }

  const envUrl = process.env.KONVERT_THEME_ZIP_URL?.trim()
  if (envUrl) return { ok: true, url: envUrl, source: 'env' }

  try {
    const { data, error } = await opts
      .getStorage()
      .createSignedUrl(THEME_OBJECT_PATH, THEME_SIGNED_URL_TTL_SECONDS)
    if (error || !data?.signedUrl) {
      return {
        ok: false,
        message:
          `Thème Konvert CRO introuvable dans le stockage (${THEME_BUCKET}/${THEME_OBJECT_PATH}) : ` +
          `${error?.message ?? 'URL signée vide'}. Vérifie que la CI de konvert-dawn a bien publié le zip.`,
      }
    }
    return { ok: true, url: data.signedUrl, source: 'storage' }
  } catch (err) {
    return {
      ok: false,
      message: `Stockage du thème indisponible : ${err instanceof Error ? err.message : 'erreur inconnue'}.`,
    }
  }
}
