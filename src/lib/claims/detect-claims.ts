// Détection des affirmations qu'une page ne doit pas inventer.
//
// 1. Promesses de boutique chiffrées (seuil de livraison offerte, délai de
//    livraison, délai de retour/remboursement, durée de garantie) — décision
//    founder 06/12 (#75/#77).
// 2. Affirmations produit : certifications/labels, prix/récompenses,
//    allégations environnementales, allégations santé/efficacité cliniques ou
//    chiffrées — décision founder 06/12 (prod : « Neutre en carbone » sur des
//    écouteurs, « Meilleur Produit Pharma 2027 » sur un lait corps).
//
// Utilisé par : le fact-guard (génération IA), les tests de templates et le
// repère « Promesse à vérifier » de l'éditeur (anciennes pages).
// Les motifs restent étroits : mieux vaut rater une tournure rare que
// signaler du texte ordinaire (« meilleur sommeil », « livraison suivie »).

/** Minuscules, sans accents, chiffres arabes orientaux → occidentaux. */
export function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .toLowerCase()
}

// ─── Promesses de boutique chiffrées (texte brut, insensible à la casse) ────

const SHIP = '(?:shipping|livraison|delivery|envío|envio|versand|spedizione|verzending|frete)'
const RET = '(?:returns?|retours?|devoluci[oó]n|devoluç[aã]o|rückgabe|reso|retour|rembours\\w*|refund\\w*|money-back|satisfait|guarantee|garantie|garant[ií]a)'
const DAYS = '(?:days?|jours?|d[ií]as|tage[n]?|giorni|dagen)'
const DISPATCH = `(?:${SHIP.slice(3, -1)}|exp[ée]di\\w*|ship(?:s|ped|ping)?|dispatch\\w*|envoi|express|exprés|expresso|livr[ée]e?s?|delivered|versandt?|consegna|entrega|levering)`
const DELAY = `\\d+\\s*(?:[-–à]|to|a|bis|tot)?\\s*\\d*\\s*(?:h\\b|hrs?\\b|heures?|hours?|std|horas?|ore|uur|u\\b|${DAYS}|business days|jours ouvrés)`
const WARRANTY = '(?:garantie|warranty|guarantee|garant[ií]a|garanzia|gegarandeerd|guaranteed)'
const DURATION = '(?:\\d+[\\s-]?(?:ans?|years?|yrs?|mois|months?|a[ñn]os?|anni|jahre?n?|jaar|meses)\\b|lifetime|[àa] vie|de por vida|a vida|lebenslang|a vita|levenslang)'

export type PolicyKind = 'seuil de livraison' | 'délai de retour' | 'délai de livraison' | 'durée de garantie'

export const POLICY_PROMISE_PATTERNS: { label: PolicyKind; re: RegExp }[] = [
  // « livraison offerte dès 50€ », « free shipping over $49 », « 150€ … shipping »
  { label: 'seuil de livraison', re: new RegExp(`${SHIP}[^.\\n]{0,40}(?:over|above|from|dès|des|à partir|a partir|desde|ab|da|vanaf)\\s*(?:de\\s*)?[€$£]?\\s*\\d`, 'i') },
  { label: 'seuil de livraison', re: new RegExp(`\\d+\\s*[€$£][^.\\n]{0,30}${SHIP}`, 'i') },
  // « Gratuit dès 40€ » (le mot livraison est dans le titre de l'onglet)
  { label: 'seuil de livraison', re: /(?:gratuit\w*|free|offert\w*|gratis)\s*(?:dès|des|from|over|above|à partir de|desde|ab|vanaf)\s*[€$£]?\s*\d/i },
  // badge « Free Shipping » + sous-titre « Orders 60€+ » (deux blocs voisins)
  { label: 'seuil de livraison', re: new RegExp(`${SHIP}.{0,30}\\n?.{0,20}\\d+\\s*[€$£]\\s*\\+`, 'i') },
  // « 30-day returns », « Retour 30 jours », « remboursé sous 30 jours »
  { label: 'délai de retour', re: new RegExp(`\\d+[\\s-]?${DAYS}[^.\\n]{0,25}${RET}`, 'i') },
  { label: 'délai de retour', re: new RegExp(`${RET}[^.\\n]{0,30}\\b\\d+[\\s-]?${DAYS}`, 'i') },
  // carte de stats « 30j » + libellé « Garantie remboursement » (deux blocs voisins)
  { label: 'délai de retour', re: new RegExp(`(?:^|\\n)\\s*\\d+\\s?(?:j|d|${DAYS})\\s*\\n\\s*${RET}`, 'i') },
  // « Expédition sous 24h », « Express 48h », « 24h shipping »
  { label: 'délai de livraison', re: new RegExp(`${DISPATCH}[^.\\n]{0,30}?${DELAY}`, 'i') },
  { label: 'délai de livraison', re: new RegExp(`${DELAY}[^.\\n]{0,20}${DISPATCH}`, 'i') },
  // « Garantie 2 ans », « 5-year warranty », « Lifetime warranty », « garanti à vie »
  { label: 'durée de garantie', re: new RegExp(`${WARRANTY}[^.\\n]{0,25}${DURATION}`, 'i') },
  { label: 'durée de garantie', re: new RegExp(`${DURATION}[^.\\n]{0,25}${WARRANTY}`, 'i') },
  // carte « 2 ans » + libellé « Garantie » (deux blocs voisins)
  { label: 'durée de garantie', re: new RegExp(`(?:^|\\n)\\s*${DURATION}\\s*\\n\\s*${WARRANTY}`, 'i') },
  // libellé « Garantie » + valeur « 12 mois constructeur », carte « 24h » + « Livraison express »
  { label: 'durée de garantie', re: new RegExp(`${WARRANTY}\\s*\\n\\s*${DURATION}`, 'i') },
  { label: 'délai de livraison', re: new RegExp(`(?:^|\\n)\\s*${DELAY}\\s*\\n\\s*${DISPATCH}`, 'i') },
]

/**
 * Promesses chiffrées trouvées dans un texte. Les lignes non vides sont testées
 * seules et par paires voisines (badge + sous-titre).
 */
export function findPolicyPromises(text: string): string[] {
  const hits: string[] = []
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const chunks = [...lines, ...lines.slice(1).map((l, i) => `${lines[i]}\n${l}`)]
  for (const line of chunks) {
    for (const { label, re } of POLICY_PROMISE_PATTERNS) {
      const m = line.match(re)
      if (m) hits.push(`${label}: « ${m[0].trim()} »`)
    }
  }
  return hits
}

// ─── Affirmations produit (texte replié : minuscules, sans accents) ─────────

export type ProductClaimKind = 'certification' | 'récompense' | 'environnement' | 'santé'

export type ProductClaimPattern = { id: string; kind: ProductClaimKind; re: RegExp }

// Chaque motif a un id : le fact-guard n'autorise une affirmation que si la
// source déclenche le MÊME id (« certifié bio » dans la source n'autorise pas
// « vegan » ni « hypoallergénique »).
export const PRODUCT_CLAIM_PATTERNS: ProductClaimPattern[] = [
  // Certifications / labels
  { id: 'organic', kind: 'certification', re: /\b(?:bio|biologiques?|organic|organico|biologico|biologisch|agriculture biologique|cosmebio)\b/ },
  { id: 'ecocert', kind: 'certification', re: /\becocert\b/ },
  { id: 'certified', kind: 'certification', re: /\bcertifi(?:e|ee|es|ees|ed|cation|cations|cado|cada|ziert)\b/ },
  { id: 'vegan', kind: 'certification', re: /\b(?:vegan|vegane|veganes|vegetalien(?:ne)?s?)\b/ },
  { id: 'cruelty-free', kind: 'certification', re: /cruelty.?free|non teste(?:e|s|es)? sur (?:les )?animaux|not tested on animals/ },
  { id: 'hypoallergenic', kind: 'certification', re: /\bhypo.?allergeni\w*/ },
  { id: 'dermatological', kind: 'certification', re: /dermatologiquement teste\w*|teste\w* dermatologiquement|sous controle dermatologique|dermatologically tested|dermatologist.?(?:tested|approved|recommended)|approuve\w* par (?:les )?dermatologues|recommande\w* par (?:les )?(?:dermatologues|medecins|pediatres|pharmaciens)/ },
  { id: 'medical-device', kind: 'certification', re: /\bfda\b|marquage ce\b|\bce medical|dispositif medical|medical device/ },
  { id: 'lab-tested', kind: 'certification', re: /(?:teste|controle|valide)e?s? en laboratoire|lab(?:oratory)?.tested/ },
  // Prix / récompenses
  { id: 'award', kind: 'récompense', re: /meilleur produit|produit de l.annee|product of the year|best product of|\belue?s? (?:meilleure?s?|produit|n°|numero|1ere?|premiere?)|prix de l.innovation|\bawards?\b|award.winning|medaille d.or|gold medal|\blaureat/ },
  // Allégations environnementales
  { id: 'carbon', kind: 'environnement', re: /neutre en carbone|carbon.?neutral|neutralite carbone|zero carbone|compense\w* carbone|carbon.?offset/ },
  { id: 'eco', kind: 'environnement', re: /eco.?responsable|eco.?friendly|ecologique|respectueu\w* de (?:l.environnement|la planete)|environmentally friendly|planet.?friendly|\bsustainable\b/ },
  { id: 'recyclable', kind: 'environnement', re: /\brecyclable|\brecycle(?:e|s|es|d)?\b|biodegradable|compostable/ },
  // Allégations santé / efficacité cliniques ou chiffrées
  { id: 'clinical', kind: 'santé', re: /cliniquement|clinically|etude clinique|clinical (?:study|trial)|scientifiquement (?:prouve|demontre)|prouve\w* scientifiquement|scientifically proven/ },
  { id: 'percent-users', kind: 'santé', re: /\d+(?:[.,]\d+)?\s?% (?:des |of )?(?:utilisat|client|femme|homme|personne|testeu|participant|users|customers|women|men|people|testers)/ },
]

export type ProductClaimHit = { id: string; kind: ProductClaimKind; match: string }

/** Affirmations produit trouvées dans un texte (n'importe quelle langue/casse). */
export function findProductClaims(text: string): ProductClaimHit[] {
  if (!text) return []
  const folded = foldText(text)
  const hits: ProductClaimHit[] = []
  for (const { id, kind, re } of PRODUCT_CLAIM_PATTERNS) {
    const m = folded.match(re)
    if (m) hits.push({ id, kind, match: m[0] })
  }
  return hits
}
