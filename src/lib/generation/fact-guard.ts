// Garde-fou anti-invention (couche code, après génération LLM).
//
// Règle dure : une page générée ne doit afficher AUCUN chiffre, avis, note,
// nombre de clients/ventes, garantie, délai/zone de livraison, certification,
// technologie nommée ou marque déposée qui n'est pas présent dans les données
// sources scrapées. Le prompt le demande (couche a) ; ce module l'impose
// déterministiquement (couche b) car DeepSeek ne suit pas toujours la consigne
// (cf. rollback prompt v2 : 58,5 % d'hallucination press_logos).
//
// Risque juridique couvert : pratiques commerciales trompeuses (art. L121-2
// code conso), faux avis (L121-4), fausse urgence (DSA / directive Omnibus).
//
// Stratégie : on préfère sur-supprimer (section masquée) que publier une
// allégation non sourcée. Les renderers masquent déjà une section dont le
// champ est absent/vide.

import type { LandingPageData, ScrapedProduct } from '@/types'
import { parsePrice } from '@/lib/price/parse-price'
import { sanitizeSocialLinks } from '@/lib/scraper/social-links'
import { findProductClaims } from '@/lib/claims/detect-claims'

// ─── Normalisation texte ────────────────────────────────────────────────────

function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    // chiffres arabes orientaux → occidentaux
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .toLowerCase()
}

// ─── Chiffres ───────────────────────────────────────────────────────────────

const NUMBER_RE = /\d+(?:[\s  .,']\d+)*/g

// Valeur numérique d'un token ("2 347" → 2347, "4,8" → 4.8, "659.95" → 659.95).
function numericValue(token: string): number | null {
  const compact = token.replace(/[\s  ']/g, '')
  const lastSep = Math.max(compact.lastIndexOf('.'), compact.lastIndexOf(','))
  let normalized: string
  if (lastSep === -1) {
    normalized = compact
  } else {
    const decimals = compact.slice(lastSep + 1)
    const intPart = compact.slice(0, lastSep).replace(/[.,]/g, '')
    // "2.347" / "1,230" = séparateur de milliers (3 chiffres après)
    normalized = decimals.length === 3 ? intPart + decimals : `${intPart}.${decimals}`
  }
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

function extractNumbers(text: string): number[] {
  const out: number[] = []
  for (const m of fold(text).matchAll(NUMBER_RE)) {
    const v = numericValue(m[0])
    if (v != null) out.push(v)
  }
  return out
}

// ─── Familles d'allégations ─────────────────────────────────────────────────
// Une famille n'est autorisée dans la sortie que si la source l'évoque.
// Mots-clés repliés (sans accents, minuscules), multi-langues.

type ClaimFamily = 'shipping' | 'guarantee' | 'returns' | 'certification' | 'social' | 'urgency' | 'availability'

const FAMILY_PATTERNS: Record<ClaimFamily, RegExp> = {
  shipping: /livraison|livre(?:e|s)? en|expedi|shipping|ships? |deliver|envio|entrega|versand|liefer|spedizion|consegn|verzend|bezorg|levering|شحن|توصيل|配送|发货|运费/,
  guarantee: /garanti|guarantee|warrant|rembours|refund|money.back|satisfait ou|ضمان|保修|保证/,
  returns: /retour|return|devoluc|devoluç|ruckgab|rucksend|\breso\b|terugstur|إرجاع|退货/,
  certification: /certifi|brevet|patent|clinique|clinical|dermatolog|laborato|lab.test|teste(?:e|s)? par|tested by|approuve|approved|recommande(?:e|s)? par|recommended by|etude|study|studies|\biso\b|\bfda\b|oeko/,
  social: /\bavis\b|review|clients?\b|customers?\b|kunden|clientes|klanten|acheteurs|buyers|vendu|sold|verkauft|vendid|best.?seller|n°\s?1|#\s?1|number one|numero un|satisfait|satisfied/,
  // Affirmations d'absence / de disponibilité (QA 2026-12-05 : « Aucune
  // variante n'est proposée… version unique » sur une fiche à plusieurs options)
  availability: /(?:aucune?|pas d.|sans|ni) (?:autre )?(?:variante|option|declinaison|taille|couleur|coloris|modele|version)s?|(?:version|taille|couleur|coloris|modele|format) unique|une seule (?:taille|couleur|version|option|variante|declinaison)|n.existe qu.en|disponible uniquement en|only (?:one|available in)|one.size|single (?:size|version|variant|colou?r)|no (?:other )?(?:variants?|options?|sizes?|colou?rs?)|en stock|rupture|out of stock|in stock/,
  urgency: /aujourd.hui seulement|seulement aujourd|today only|only today|stock limite|limited stock|plus que \d|only \d+ left|derni(?:er|ere)s? (?:exemplaires|pieces|unites)|offre de lancement|launch offer|offre limitee|limited offer|limited.time|duree limitee|temps limite|expire|compte a rebours|countdown|avant minuit|ends tonight|se termine|epuis|sold out soon|hoy solo|solo hoy|nur heute|solo oggi|so hoje/,
}

// Marques déposées / technologies "propriétaires" (HydroFlex™, ®…)
const TRADEMARK_RE = /[™®]|\(tm\)|\(r\)/i

export type SourceFacts = {
  text: string
  numbers: number[]
  families: Set<ClaimFamily>
  /** Affirmations produit (certification, label, récompense, environnement, santé) présentes dans la source. */
  claimIds: Set<string>
}

export function buildSourceFacts(product: ScrapedProduct): SourceFacts {
  const parts = [
    product.title ?? '',
    product.description ?? '',
    ...(product.variants ?? []).flatMap(v => [v.name, ...(v.values ?? [])]),
  ]
  const text = fold(parts.join(' \n '))
  const numbers = extractNumbers(parts.join(' \n '))
  for (const p of [product.price, product.original_price]) {
    const v = parsePrice(p, product.currency)
    if (v != null) numbers.push(Number(v))
  }
  if (product.rating != null) numbers.push(product.rating)
  if (product.reviews_count != null) numbers.push(product.reviews_count)
  for (const v of product.variants ?? []) numbers.push((v.values ?? []).length)

  const families = new Set<ClaimFamily>()
  for (const [family, re] of Object.entries(FAMILY_PATTERNS) as [ClaimFamily, RegExp][]) {
    if (re.test(text)) families.add(family)
  }
  // Une note/nb d'avis scrapé = preuve sociale sourcée
  if (product.rating != null || product.reviews_count != null) families.add('social')
  const claimIds = new Set(findProductClaims(parts.join(' \n ')).map(c => c.id))
  return { text, numbers, families, claimIds }
}

// Vrai si le texte contient une allégation non présente dans la source.
export function hasUnsupportedClaim(text: string, src: SourceFacts): boolean {
  if (!text) return false
  const folded = fold(text)

  if (TRADEMARK_RE.test(text)) {
    // Toléré uniquement si le terme marqué figure tel quel dans la source
    const marked = text.match(/([\p{L}\p{N}-]+)\s*[™®]/u)?.[1]
    if (!marked || !src.text.includes(fold(marked))) return true
  }

  for (const n of extractNumbers(text)) {
    if (!src.numbers.some(s => Math.abs(s - n) < 0.005)) return true
  }

  for (const [family, re] of Object.entries(FAMILY_PATTERNS) as [ClaimFamily, RegExp][]) {
    // L'urgence n'est jamais acceptée sans donnée source explicite
    if (re.test(folded) && !src.families.has(family)) return true
  }

  // Certification, label, récompense, allégation environnementale ou santé :
  // autorisée seulement si la source affirme la MÊME chose (« bio » dans la
  // source n'autorise ni « vegan » ni « neutre en carbone »). Décision founder 06/12.
  for (const claim of findProductClaims(text)) {
    if (!src.claimIds.has(claim.id)) return true
  }
  return false
}

// Retire les phrases porteuses d'une allégation non sourcée.
export function stripUnsupportedSentences(text: string, src: SourceFacts): string {
  if (!text) return text
  const sentences = text.split(/(?<=[.!?…])\s+/)
  return sentences.filter(s => !hasUnsupportedClaim(s, src)).join(' ').trim()
}

// ─── Garde-fou principal ────────────────────────────────────────────────────

/**
 * Supprime/neutralise toute allégation absente des données sources.
 * Mutation-free : retourne un nouvel objet.
 */
export function enforceSourceFacts(input: LandingPageData, product: ScrapedProduct): LandingPageData {
  const src = buildSourceFacts(product)
  const d: LandingPageData = { ...input }
  const clean = (s: string | undefined) => stripUnsupportedSentences(s ?? '', src)
  const keep = (s: string | undefined) => !!s && !hasUnsupportedClaim(s, src)

  // Champs scalaires : on retire la phrase fautive, jamais le champ entier
  d.headline = clean(d.headline) || d.product_name || ''
  d.subtitle = clean(d.subtitle)
  d.cta = keep(d.cta) ? d.cta : ''
  if (typeof d.final_pitch === 'string') d.final_pitch = clean(d.final_pitch)

  // Urgence : aucune urgence sans donnée source (pas de date de fin scrapée
  // aujourd'hui → toujours vide). Le prix barré reste affiché par le template.
  d.urgency = ''
  d.stock_signal = null

  // Bénéfices / badges / listes : on filtre les items
  d.benefits = (d.benefits ?? []).filter(keep)
  if (d.hero_badges) d.hero_badges = d.hero_badges.filter(keep)
  d.faq = (d.faq ?? []).filter(f => keep(f.question) && keep(f.answer))

  // Inventions par construction : jamais publiées
  // - témoignages : aucun avis texte n'est scrapé → faux avis (L121-4)
  // - founder_note : fondateur fictif
  // - bonuses / value_stack / bundle_offer : offres et valeurs inventées
  // - photo_descriptions : clients fictifs (prénoms UGC)
  delete d.testimonials
  delete d.founder_note
  delete d.bonuses
  delete d.value_stack
  d.bundle_offer = null
  delete d.photo_descriptions

  // Preuve sociale : uniquement la note/nb d'avis réellement scrapés
  delete d.social_proof
  if (product.rating != null && product.reviews_count != null && product.reviews_count > 0) {
    const nf = new Intl.NumberFormat('fr-FR')
    d.social_proof = {
      customers: '',
      sold: '',
      rating: `${nf.format(product.rating)}/5 (${nf.format(product.reviews_count)})`,
    }
  }

  // Presse : seulement si la publication est citée dans la source
  if (d.press_mentions) d.press_mentions = d.press_mentions.filter(p => src.text.includes(fold(p)))
  if (d.press_logos) d.press_logos = d.press_logos.filter(p => src.text.includes(fold(p.publication)))

  // Garantie : seulement si la source en parle ET sans chiffre inventé
  if (d.guarantee) {
    const g = d.guarantee
    const all = `${g.title} ${g.description} ${g.duration}`
    if (!src.families.has('guarantee') || hasUnsupportedClaim(all, src)) delete d.guarantee
  }

  // Mécanisme unique : nom "propriétaire" inventé par construction du prompt
  if (d.unique_mechanism) {
    const um = d.unique_mechanism
    const nameInSource = !!um.name && src.text.includes(fold(um.name).replace(/[™®]/g, '').trim())
    if (!nameInSource) {
      delete d.unique_mechanism
    } else {
      um.description = clean(um.description)
      um.proof = keep(um.proof) ? um.proof : ''
    }
  }

  if (d.risk_reversal) d.risk_reversal = d.risk_reversal.filter(r => keep(`${r.title} ${r.description}`))
  if (d.features) d.features = d.features.filter(f => keep(`${f.title} ${f.description}`))
  if (d.how_it_works) d.how_it_works = d.how_it_works.filter(s => keep(`${s.title} ${s.description}`))
  if (d.before_after) d.before_after = d.before_after.filter(b => keep(`${b.before} ${b.after}`))
  if (d.target_audience) d.target_audience = d.target_audience.filter(a => keep(`${a.profile} ${a.pain}`))
  if (d.objections) d.objections = d.objections.filter(o => keep(o.response))
  if (d.comparison) {
    d.comparison = {
      ...d.comparison,
      without: d.comparison.without.filter(keep),
      with: d.comparison.with.filter(keep),
    }
    if (d.comparison.with.length === 0) delete d.comparison
  }
  if (d.competitor_comparison) {
    const cc = d.competitor_comparison
    const cells = [...cc.criteria, ...cc.us.values, ...cc.them.flatMap(t => t.values)]
    if (cells.some(c => hasUnsupportedClaim(c, src))) delete d.competitor_comparison
  }
  if (d.story) {
    d.story = {
      problem: clean(d.story.problem),
      agitation: clean(d.story.agitation),
      solution: clean(d.story.solution),
      transformation: clean(d.story.transformation),
    }
  }
  // Communauté : uniquement avec de vrais profils sociaux scrapés
  const social = sanitizeSocialLinks(product.social_links)
  if (social.length > 0) d.social_links = social
  else delete d.social_links
  if (d.community_callout && (social.length === 0 || !keep(`${d.community_callout.title} ${d.community_callout.description}`))) {
    delete d.community_callout
  }

  return d
}
