// Détection des affirmations qu'une page ne doit pas inventer.
//
// 1. Promesses de boutique chiffrées (seuil de livraison offerte, délai de
//    livraison, délai de retour/remboursement, durée de garantie) — décision
//    founder 06/12 (#75/#77).
// 2. Affirmations produit : certifications/labels, prix/récompenses,
//    allégations environnementales, allégations santé/efficacité cliniques ou
//    chiffrées — décision founder 06/12 (prod : « Neutre en carbone » sur des
//    écouteurs, « Meilleur Produit Pharma 2027 » sur un lait corps).
// 3. Promesses commerciales NON chiffrées (satisfait ou remboursé, livraison /
//    retours gratuits, « sans condition », « testé & approuvé », qualité
//    garantie) et affirmations de matière (or 18 carats, plaqué or, argent 925,
//    cuir véritable…) — décision founder 06/12 : le marchand ne les offre /
//    ne les vend peut-être pas.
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

export type PolicyKind = 'seuil de livraison' | 'délai de retour' | 'délai de livraison' | 'durée de garantie' | 'délai de support'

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
  // « Réponse sous 24 h », « Support 7j/7 en moins de 2 h », « We reply within 24 hours »
  { label: 'délai de support', re: /(?:r[ée]pon(?:se|dons|d)|support|service client|sav\b|answer|repl(?:y|ies)|respond\w*|respuesta|antwort|risposta|resposta)[^.\n]{0,25}?(?:sous|en moins de|within|in under|under|en|in|dans les)\s*\d+\s*(?:h\b|heures?|hours?|hrs?\b|min\b|minutes?|jours?|days?|horas?|stunden|ore)/i },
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

export type ProductClaimKind = 'certification' | 'récompense' | 'environnement' | 'santé' | 'promesse' | 'matière'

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
  { id: 'vet-approved', kind: 'certification', re: /vet(?:erinarian)?.(?:approved|recommended)|approuve\w* par (?:les )?veterinaires|recommande\w* par (?:les )?veterinaires/ },
  { id: 'lab-tested', kind: 'certification', re: /(?:teste|controle|valide)e?s? en laboratoire|lab(?:oratory)?.tested/ },
  // Prix / récompenses
  { id: 'award', kind: 'récompense', re: /meilleur produit|produit de l.annee|product of the year|best product of|\belue?s? (?:meilleure?s?|produit|n°|numero|1ere?|premiere?)|prix de l.innovation|\bawards?\b|award.winning|medaille d.or|gold medal|\blaureat/ },
  // Allégations environnementales
  { id: 'carbon', kind: 'environnement', re: /neutre en carbone|carbon.?neutral|neutralite carbone|zero carbone|compense\w* carbone|carbon.?offset/ },
  { id: 'eco', kind: 'environnement', re: /eco.?responsable|eco.?friendly|ecologique|respectueu\w* de (?:l.environnement|la planete)|environmentally friendly|planet.?friendly|\bsustainable\b/ },
  { id: 'recyclable', kind: 'environnement', re: /\brecyclable|\brecycle(?:e|s|es|d)?\b|biodegradable|compostable/ },
  // Allégations santé / efficacité cliniques ou chiffrées
  { id: 'clinical', kind: 'santé', re: /cliniquement|clinically|etude clinique|clinical (?:study|trial)|scientifiquement (?:prouve|demontre)|prouve\w* scientifiquement|scientifically proven/ },
  { id: 'natural', kind: 'santé', re: /100 ?% (?:naturel|natural|natur|naturale|natureza)\w*|(?:entierement|totalement|purement|100 ?% d.origine) naturel\w*|all.natural|chemical.free|sans (?:aucun )?(?:produits? )?chimiques?/ },
  { id: 'percent-users', kind: 'santé', re: /\d+(?:[.,]\d+)?\s?% (?:des |of )?(?:utilisat|client|femme|homme|personne|testeu|participant|users|customers|women|men|people|testers)/ },
  // Promesses commerciales non chiffrées (« Garantie fabricant », « Livraison
  // suivie » restent neutres : seule la promesse de gratuité / remboursement compte)
  { id: 'money-back', kind: 'promesse', re: /satisfait\w* ou rembourse\w*|on vous rembourse|nous vous remboursons|on te rembourse|vous (?:etes|serez) rembourse\w*|we(?:'ll| will)? refund you|we.ll give you a (?:full )?refund|money.?back|remboursement garanti|garantie (?:de )?remboursement|rembourse\w* sans|full refund|soddisfatti o rimborsati|satisfeito ou reembolsado|devolucion (?:del|de su) dinero|geld.?zuruck/ },
  { id: 'free-shipping', kind: 'promesse', re: /livraison (?:et|&) retours? (?:gratuit|offert)\w*|free shipping (?:and|&) returns|(?:livraison|expedition|envoi|frais de port|frais d.envoi)s? (?:offert|gratuit|gratis)\w*|free (?:shipping|delivery|standard shipping)|ships? (?:for )?free|complimentary (?:shipping|delivery)|envio gratis|envio gratuito|entrega gratuita|kostenlose?r? (?:versand|lieferung)|versandkostenfrei|spedizione gratuita|gratis verzending|frete gratis/ },
  { id: 'free-returns', kind: 'promesse', re: /retours? (?:gratuit|offert|facile|accepte)\w*|free returns?|easy returns?|hassle.free returns?|returns? (?:are )?(?:free|accepted)|devoluci(?:on|ones) gratis|kostenlose? (?:ruckgabe|rucksendung)|reso gratuito|gratis retour|resi accettati|devoluciones aceptadas|devolucoes aceites|ruckgabe moglich|retourneren mogelijk/ },
  { id: 'no-conditions', kind: 'promesse', re: /sans (?:aucune )?conditions?\b|no conditions|no questions asked|sans poser de questions?|sin condiciones|ohne bedingungen|senza condizioni/ },
  { id: 'satisfaction', kind: 'promesse', re: /satisfaction (?:garantie|guarantee|guaranteed|assuree)|garantie satisfaction|100 ?% satisfait|satisfait a 100/ },
  { id: 'authenticity', kind: 'promesse', re: /authenticite garantie|authenticity guaranteed|guaranteed authentic|certificat d.authenticite|certificate of authenticity/ },
  { id: 'free-gift', kind: 'promesse', re: /(?:ecrin|coffret|boite|emballage) (?:cadeau )?offert|cadeau offert|echantillon (?:gratuit|offert)|gift box (?:included|offered)|free (?:gift|sample)/ },
  { id: 'tested-approved', kind: 'promesse', re: /teste\w* (?:&|et|and) approuve\w*|tested (?:&|and) approved|qualite (?:premium |superieure )?garantie|quality guaranteed|guaranteed quality|qualite certifiee|calidad garantizada|qualitat garantiert|qualita garantita/ },
  // Matières (« or » conjonction exclue : seulement « en or », « plaqué or », « or 18 carats »…)
  { id: 'gold', kind: 'matière', re: /\b(?:en|plaque|plaquee|plaques|plaquees|dore\w* a l.)\s?or\b|\bor (?:massif|jaune|blanc|rose|fin|\d+\s?(?:carats?|k|kt))\b(?! gold)|\b(?:9|14|18|22|24)\s?(?:carats?|kt|ct)\b|\b(?:9|14|18|22|24)\s?k\s?(?:gold|or)\b|gold.?(?:plated|filled)|(?:solid|real|pure) gold|\bvermeil\b|\boro (?:macizo|de \d+)|\becht ?gold|\bvergoldet/ },
  { id: 'silver', kind: 'matière', re: /argent (?:925|massif|sterling|fin|veritable)|(?:plaque|plaquee) argent|sterling silver|silver 925|925 (?:sterling )?silver|\bs925\b|silver.?plated|(?:solid|real|pure) silver|plata (?:de ley|925|esterlina)|sterlingsilber|argento 925/ },
  { id: 'leather', kind: 'matière', re: /cuir (?:veritable|pleine fleur|de vachette|vachette|d.agneau|italien|naturel)|vrai cuir|(?:genuine|real|full.grain|top.grain|italian) leather|cuero (?:genuino|autentico|legitimo)|echtleder|echtes leder|vera pelle|pelle vera|couro legitimo/ },
  { id: 'fine-fabric', kind: 'matière', re: /(?:pure|100 ?%) (?:soie|cachemire|silk|cashmere|seda|seide|seta)|(?:soie|cachemire) (?:naturelle?|veritable|de mongolie)|(?:pure|100 ?%) (?:laine )?merinos|100 ?% merino|(?:pure|100 ?%) (?:lin|linen)\b/ },
  { id: 'gem', kind: 'matière', re: /(?:vrais?|veritables?|naturel(?:le)?s?) (?:diamants?|saphirs?|rubis|emeraudes?|perles?)|(?:diamants?|saphirs?|emeraudes?|perles?) (?:veritables?|naturel(?:le)?s?|fines?|de culture)|(?:real|natural|genuine) (?:diamonds?|sapphires?|rubies|emeralds?|pearls?)|freshwater pearls?|perles? d.eau douce|pierres? precieuses|precious (?:stones|gems)/ },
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
