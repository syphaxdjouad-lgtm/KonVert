import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  resolveThemeZipUrl,
  THEME_OBJECT_PATH,
  THEME_SIGNED_URL_TTL_SECONDS,
  type ThemeZipStorage,
} from '../theme-zip-url'

function storage(result: Awaited<ReturnType<ThemeZipStorage['createSignedUrl']>>) {
  const createSignedUrl = vi.fn().mockResolvedValue(result)
  return { createSignedUrl, getStorage: () => ({ createSignedUrl }) }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('resolveThemeZipUrl', () => {
  it('zipUrl explicite prioritaire, sans toucher au stockage', async () => {
    vi.stubEnv('KONVERT_THEME_ZIP_URL', 'https://env.example.com/t.zip')
    const s = storage({ data: { signedUrl: 'https://signed' }, error: null })
    const r = await resolveThemeZipUrl({ requested: 'https://req.example.com/t.zip', getStorage: s.getStorage })
    expect(r).toEqual({ ok: true, url: 'https://req.example.com/t.zip', source: 'request' })
    expect(s.createSignedUrl).not.toHaveBeenCalled()
  })

  it('KONVERT_THEME_ZIP_URL définie → utilisée en priorité sur le bucket', async () => {
    vi.stubEnv('KONVERT_THEME_ZIP_URL', 'https://env.example.com/t.zip')
    const s = storage({ data: { signedUrl: 'https://signed' }, error: null })
    const r = await resolveThemeZipUrl({ getStorage: s.getStorage })
    expect(r).toEqual({ ok: true, url: 'https://env.example.com/t.zip', source: 'env' })
    expect(s.createSignedUrl).not.toHaveBeenCalled()
  })

  it('sinon → URL signée 10 min de konvert-cro/latest.zip', async () => {
    vi.stubEnv('KONVERT_THEME_ZIP_URL', '')
    const s = storage({ data: { signedUrl: 'https://proj.supabase.co/storage/v1/object/sign/x?token=t' }, error: null })
    const r = await resolveThemeZipUrl({ getStorage: s.getStorage })
    expect(r).toEqual({ ok: true, url: 'https://proj.supabase.co/storage/v1/object/sign/x?token=t', source: 'storage' })
    expect(s.createSignedUrl).toHaveBeenCalledWith(THEME_OBJECT_PATH, THEME_SIGNED_URL_TTL_SECONDS)
    expect(THEME_SIGNED_URL_TTL_SECONDS).toBe(600)
  })

  it('objet absent du bucket → erreur actionnable', async () => {
    vi.stubEnv('KONVERT_THEME_ZIP_URL', '')
    const s = storage({ data: null, error: { message: 'Object not found' } })
    const r = await resolveThemeZipUrl({ getStorage: s.getStorage })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toMatch(/Object not found.*konvert-dawn/)
  })

  it('client stockage qui lève (env service role absente) → erreur, pas d’exception', async () => {
    vi.stubEnv('KONVERT_THEME_ZIP_URL', '')
    const r = await resolveThemeZipUrl({
      getStorage: () => {
        throw new Error('SUPABASE_SERVICE_ROLE_KEY requis')
      },
    })
    expect(r).toEqual({ ok: false, message: 'Stockage du thème indisponible : SUPABASE_SERVICE_ROLE_KEY requis.' })
  })
})
