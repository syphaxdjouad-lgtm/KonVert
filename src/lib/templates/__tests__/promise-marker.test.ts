/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest'
import { withPromiseFlags, PROMISE_ATTR_NAME, PROMISE_BADGE_LABEL, PROMISE_STYLE_ID } from '../promise-marker'
import { withExampleBadges, EXAMPLE_ATTR } from '../example-marker'
import { stripEditorMarkup, renderPageForExport } from '@/lib/pages/export-page'
import { TEMPLATES } from '@/lib/templates'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'

// Anciennes pages : on ne réécrit pas le texte, l'éditeur signale les promesses
// chiffrées et les affirmations produit avec un badge « Promesse à vérifier ».

// Exécute le script réellement injecté dans l'iframe d'aperçu, sur un DOM de test.
async function runInEditor(body: string): Promise<Document> {
  const injected = withPromiseFlags('<head></head>')
  const script = injected.match(/<script id="[^"]+">([\s\S]*?)<\/script>/)![1]!
  document.body.innerHTML = body
  new Function(script)()
  return document
}

const flagged = (doc: Document) =>
  [...doc.querySelectorAll(`[${PROMISE_ATTR_NAME}]`)].map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim())

describe('withPromiseFlags — repérage dans l’aperçu éditeur', () => {
  it('signale les promesses chiffrées et les affirmations produit', async () => {
    const doc = await runInEditor(`
      <p>Expédié <strong>sous 24 h</strong> depuis notre entrepôt.</p>
      <p>Retour gratuit pendant 30 jours.</p>
      <div>Garantie 2 ans</div>
      <span class="badge">Livraison offerte dès 50 €</span>
      <li>Certifié bio et contrôlé en laboratoire</li>
      <h3>Élu Meilleur Produit Pharma 2027</h3>
      <p>Neutre en carbone</p>
      <p>Une texture fluide qui pénètre vite.</p>
      <p>Livraison suivie, paiement sécurisé.</p>
      <p>Un meilleur sommeil chaque soir.</p>
    `)
    expect(flagged(doc)).toEqual([
      'Expédié sous 24 h depuis notre entrepôt.',
      'Retour gratuit pendant 30 jours.',
      'Garantie 2 ans',
      'Livraison offerte dès 50 €',
      'Certifié bio et contrôlé en laboratoire',
      'Élu Meilleur Produit Pharma 2027',
      'Neutre en carbone',
    ])
  })

  it('ne modifie pas le texte', async () => {
    const doc = await runInEditor('<p>Expédié sous 24 h.</p>')
    expect(doc.querySelector('p')!.textContent).toBe('Expédié sous 24 h.')
  })

  it('ignore les blocs d’exemple (déjà badgés « Exemple »)', async () => {
    const doc = await runInEditor(`<div ${EXAMPLE_ATTR}><p>Reçu en 48h, certifié bio !</p></div>`)
    expect(flagged(doc)).toEqual([])
  })

  it('injecte le style une seule fois, avec le libellé', () => {
    const once = withPromiseFlags('<html><head></head><body></body></html>')
    expect(withPromiseFlags(once)).toBe(once)
    expect(once).toContain(PROMISE_BADGE_LABEL)
    expect(once.match(new RegExp(`id="${PROMISE_STYLE_ID}"`, 'g'))).toHaveLength(1)
  })
})

describe('export / publication — aucun repère « Promesse à vérifier »', () => {
  it('stripEditorMarkup retire attribut, style et script', async () => {
    const doc = await runInEditor('<p>Garantie 2 ans</p>')
    const saved = doc.documentElement.outerHTML
    expect(saved).toContain(PROMISE_ATTR_NAME)
    const out = stripEditorMarkup(saved)
    expect(out).not.toContain(PROMISE_ATTR_NAME)
    expect(out).not.toContain(PROMISE_STYLE_ID)
    expect(out).not.toContain(PROMISE_BADGE_LABEL)
    expect(out).toContain('Garantie 2 ans')
  })

  it.each(TEMPLATES.map((t) => t.id))('%s : HTML d’aperçu éditeur enregistré tel quel → export propre', (slug) => {
    const data = { ...mockLandingDataFull, language: 'fr', price: '149', original_price: '199', _template_slug: slug }
    const res = renderPageForExport({ html_content: null, json_content: data })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    // Simule un HTML enregistré depuis l'aperçu éditeur (badges + repères).
    const editorHtml = withPromiseFlags(withExampleBadges(res.html)).replace('<body', `<body ${PROMISE_ATTR_NAME}="true"`)
    const out = renderPageForExport({ html_content: editorHtml, json_content: null })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.html).not.toContain(PROMISE_ATTR_NAME)
    expect(out.html).not.toContain(PROMISE_STYLE_ID)
    expect(out.html).not.toContain(PROMISE_BADGE_LABEL)
  })
})
