import { UI_LABELS } from '@/lib/i18n/ui-labels'
import { decodeHtmlEntities } from '@/lib/utils/html'

// Lecture du texte d'un bouton écrit par le client. Trois réponses : achat
// certain (relié d'office), autre chose, ou doute. Un doute n'est jamais relié
// ni passé sous silence : le client choisit dans la liste de ses boutons.

export type LabelMeaning = 'buy' | 'maybe' | 'other'

export function normalizeLabel(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' ').replace(/&(?:rarr|nbsp|#x2192);/gi, ' '))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
}

/** Sans accents latins ni voyelles et hamzas arabes : « أضِف » = « اضف ». */
const plain = (text: string) =>
  text.replace(/’/g, "'").normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0655\u0640]/g, '').normalize('NFC')

const KNOWN_BUY_LABELS = new Set(
  ['cta.addToCart', 'cta.orderNow', 'cta.buyNow'].flatMap((key) => Object.values(UI_LABELS[key] ?? {})).map((label) => normalizeLabel(String(label))),
)
// Textes écrits par nos gabarits. Connus, donc jamais un doute : la question ne
// doit porter que sur ce que le client a écrit.
const setOf = (labels: string) => new Set(labels.split('|').map(normalizeLabel))
const TEMPLATE_BUY_LABELS = setOf(
  'Acheter les Soldes|Shop the Sale|Comprar Ofertas|تسوق التخفيضات|Zum Sale|Comprar Promoção|Shop de Sale|Jetzt entdecken|Nu ontdekken|Scopri ora|选购促销',
)
const TEMPLATE_OTHER_LABELS = setOf(
  'All assets|Antioxidant|Collagen|Hyaluron|Natural Retinol|Peptides|Protein|Purifying|Supplement|Vitamin|One-time purchase|Join|Get in touch|Découvrir|Fabrication|' +
  'Chat|محادثة|Share|Partager|Compartir|Partilhar|Condividi|Teilen|Delen|مشاركة|Preferiti|Verlanglijst|Wunschliste|' +
  'Composition|Composición|Composizione|Composição|Zusammensetzung|Samenstelling|التركيب|Détails|Details|Detalles|Detalhes|Dettagli|التفاصيل|' +
  'Garanzia|Größentabelle|Maattabel|Guida alle taglie|Meer weten|Mehr erfahren|Saber mais|Scopri di più|尺码指南|了解更多|成分构成|' +
  'Guide d’achat en ligne|Guide d\'achat en ligne|Guía de compras online|Guia de Compras Online|J\'ai déjà essayé plein de sérums sans résultat',
)

/** Libellé standard d'un gabarit (« Commander maintenant »). */
export const isKnownBuyLabel = (label: string): boolean => KNOWN_BUY_LABELS.has(label)

const anyOf = (...parts: string[]) => new RegExp(parts.join('|'), 'u')

// ─── Achat certain : tout le texte doit se lire comme un achat ──────────────

// « ma lampe », « le pack duo » : un déterminant, puis quatre mots au plus.
const FR = "(?: (?:le|la|les|mon|ma|mes|votre|ton|ta|ce|cette|un|une|l'))(?: ?[\\p{L}-]+){0,4}"
const EN = '(?: (?:it|mine|yours|one|this|these|the|my|your))(?: [\\p{L}-]+){0,3}'
const ES = '(?: (?:el|la|los|las|mi|mis|tu|tus|un|una))(?: [\\p{L}-]+){0,3}'
const MINE_FR = '(?:le mien|la mienne|les miens|les miennes|le votre|la votre|le tien|la tienne|mon exemplaire)'
const MINE_ES = '(?:el mio|la mia|el tuyo|la tuya|el suyo|la suya)'

const BUY_RE = anyOf(
  // Français
  `^(?:je )?command(?:e|er|ez)(?:-l[ea]s?)?(?:${FR})?$`,
  `^(?:j')?achet(?:e|er|ez)(?:-l[ea]s?)?(?:${FR})?$`,
  `^je (?:l[ea]s? )?(?:veux|prends|commande|craque)(?: pour)?(?:${FR})?$`,
  "^je (?:me )?l'(?:adopte|offre|achete)$",
  "^j'en (?:profite|veux)$",
  `^(?:ajout(?:e|er|ez)(?:-l[ea]s?)?|mettre)(?:${FR})?(?: au| dans (?:mon|le|votre)| a mon) panier$`,
  "^profite[rz]? de (?:l'|cette )offre$",
  `^(?:reserve[rz]?|obten(?:ir|ez)|recevoir|prendre|adopter) ${MINE_FR}$`,
  "^voir l'offre$|^decouvrir maintenant$",
  '^(?:passer|finaliser|valider|regler|completer)(?: ma| mon| la| votre)? (?:commande|achat)$',
  '^payer$',
  // Anglais
  `^(?:i'll |i )?(?:buy|order|purchase|pre-?order)(?:${EN})?$`,
  '^(?:get|grab|claim|snag|secure|reserve) (?:it|mine|yours|one)$',
  '^(?:get|grab|claim) the (?:duo|bundle|pack|set|deal|offer)$',
  '^add(?: it| both| all)?(?: to (?:my |your |the )?(?:cart|bag|basket))?$',
  '^(?:proceed to |go to |take me to )?check ?out$',
  '^(?:complete|place|start|finalize) (?:my|your|the) (?:order|purchase)$',
  "^(?:i want|i need|i'll take) (?:it|mine|one|this)$",
  '^pay$|^shop now$',
  // Espagnol
  `^(?:l[oa]s? )?(?:compr(?:ar|a|e|o|al[oa]|arl[oa])|pedir(?:l[oa])?|pid(?:e|o|el[oa])|orden(?:ar|a))(?:${ES}| en (?:1|un) clic)?$`,
  `^(?:l[oa]s? )?quiero(?:${ES})?$`,
  '^(?:anadir|anade|agregar|agrega)(?:l[oa])? (?:al|a la|a mi|a tu) (?:carrito|cesta|bolsa)$',
  `^(?:consigue|conseguir|obtener|obten|reservar|reserva|llevate) ${MINE_ES}$`,
  '^consiguel[oa]$|^me l[oa] llevo$|^aprovechar la oferta$',
  '^(?:finalizar|completar|hacer|realizar|haz|tramitar)(?: mi| tu| el| la)? (?:compra|pedido)$',
  '^(?:ir a )?pagar$',
  // Arabe (sans hamza ni voyelles). « اشترك » (s'abonner) n'est pas « اشتر ».
  '^(?:اشتر|اشتري|اشتره|اشتريه|اشتريها|شراء|اطلب|اطلبي|اطلبه|اطلبها)(?: (?:واحدا?|واحدة|اثنين|\\S+ك))?$',
  '^(?:اضغط )?(?:هنا )?للطلب(?: اضغط)?(?: هنا)?$',
  '^اريده?ا?$|^اريد واحدة?$|^خذه?ا?$',
  '^احصل (?:عليها?|على \\S+ك)$|^احصل عليه$',
  '^(?:اضف|اضفه|اضافة) (?:الى |ل)(?:ال|ل)?سلة(?: التسوق)?$',
  '^(?:اكمل|اكمال|تاكيد|اكد|اتمام|اتم|متابعة|انهاء)(?: عملية)? (?:الطلب|الشراء|الدفع|طلبك|طلبي)$',
  '^ادفع$|^تسوق الان$',
  // Autres langues : début de phrase, comme avant.
  '^(?:(?:jetzt )?(?:kaufen|bestellen)|in den warenkorb|ich will|(?:lo )?voglio|acquista|ordina|eu quero|quero|encomendar|(?:nu )?(?:kopen|bestellen)|koop\\b|bestel\\b|in (?:de )?winkelwagen|ik wil)',
  '^(?:(?:hemen )?sat[ıi]n al|hemen al|siparis ver|sepete ekle|купить|заказать|оформить заказ|(?:добавить )?в корзину|zamow|(?:dodaj )?do koszyka|kop\\b|kop nu|bestall|lagg i)|^kup(?: teraz)?$',
  '^(?:立即|购买|我要|下单|カートに|購入|今すぐ購入|注文する|구매|주문하기|장바구니)',
)

// Précisions sans effet sur le sens, retirées avant la lecture.
const LEAD_RE = /^(?:oui|yes|si|نعم)[\s,!.]+/u
const PRICE = '(?:\\p{Sc}\\s*\\d[\\d\\s.,]*|\\d[\\d\\s.,]*\\s*(?:\\p{Sc}|eur|euros?|usd|mad|dzd|tnd|dhs?|dt|da|درهم|دينار|ريال)(?!\\p{L}))'
const PRICE_AROUND_RE = new RegExp(`^${PRICE}[^\\p{L}\\p{N}]+|[^\\p{L}\\p{N}]*(?:\\s(?:a|pour|for|por|ب))?[^\\p{L}\\p{N}]*${PRICE}$`, 'gu')
// « Payer à la livraison » : le verbe est un achat, le nom un mode de paiement.
const ON_DELIVERY = '(?:a la (?:livraison|reception)|(?:up)?on delivery|al recibir(?:lo)?|contra ?(?:entrega|reembolso)|عند الاستلام)'
const PAY_ON_DELIVERY_RE = new RegExp(`^(?:je )?(?:pay(?:er|ez|e)?|pagar?|ادفع) ${ON_DELIVERY}$`, 'u')
const COD_RE = new RegExp(`[\\s,–—-]*(?:\\b(?:et |and |y )?(?:pay(?:er|ez|e)?|paiement|payment|cash|pagar?|pago)|و?(?:الدفع|ادفع)) ${ON_DELIVERY}(?!\\p{L})[\\s,–—-]*`, 'u')
const NOW_RE = /[\s,–—-]+(?:maintenant|aujourd'hui|vite|ici|avant minuit|en (?:1|un) clic|now|today|here|ahora|ya|hoy|aqui|الان|فورا|اليوم)$/u

// ─── Autre intention ────────────────────────────────────────────────────────

// Jamais un achat, même avec un verbe d'achat : gros, abonnement, échantillon…
const NEVER_RE = anyOf(
  "newsletter|\\babonn|\\bsubscri|unsubscri|suscri|adhesion|نشرة|اشترك|اشتراك|الاشتراك",
  'en gros|wholesale|\\bbulk\\b|por mayor|a granel|mayorista|revendeur|distribuid|reseller|جملة|بالجملة',
  "gift card|carte cadeau|tarjeta regalo|بطاقة هدية|echantillon|\\bsample|muestra|عينة|catalogue|catalogo|catalog\\b",
  "\\btrack|\\bsuivre|\\bsuivi|rastrear|seguir mi|seguimiento|تتبع|status|statut|\\border history|order lookup|historique|anterior|السابقة",
  "wishlist|save for later|liste d'envies|liste de souhaits|favori|مفضلة|\\bfaq\\b|savoir plus|learn more|saber mas|اعرف المزيد|معرفة المزيد",
)
// Information, aide, contact : un achat seulement si un verbe d'achat le dit,
// et alors à confirmer (« Acheter, livraison offerte »).
const INFO_RE = anyOf(
  "\\bavis\\b|review|opinion|resena|temoignage|تقييم|اراء|guide|guia|دليل|notice|histoire|\\bstory|historia|قصت|conseil|\\btips?\\b|\\bfacts\\b",
  "livraison|shipping|delivery|envio|شحن|توصيل|retour|return|devolu|refund|rembours|reembolso|ارجاع|استرجاع|مرتجعات|garantie|warranty|guarantee|garantia|ضمان",
  "condition|\\bterms|terminos|شروط|سياسة|privacy|privacid|confidential|cookie|contact|تواصل|اتصل|support|soporte|\\baide\\b|\\baider|\\bhelp\\b|ayuda|مساعدة|دعم",
  "devis|\\bquote|presupuesto|عرض سعر|rendez-vous|\\bcita\\b|appointment|rappel|\\bappel\\b|استشارة|telephone|by phone|telefono|هاتف|informacion|\\binformation|معلومات|novedades|\\bupdates?\\b",
  "\\bapp\\b|تطبيق|ebook|webinar|recipe|recette|كتاب|مجاني|gratuit guide|calendar|calendrier|directions|\\bsizes?\\b|taille|talla|مقاس|quiz|diagnos|store locator|find a store|magasin",
  "promo\\b|\\bcode\\b|codigo|كود|parrainage|affili|connecter|connexion|\\blog ?in|sign ?in|sign ?up|inscri|سجل|amazon|occasion|programme?\\b|\\bclub\\b|marque\\b|back program|email|e-mail|confian[cz]|segura",
)
const QUESTION_RE = /\b(?:comment|ou|pourquoi|combien|quand|quel|quelle|puis-je|peut-on|est-ce|how|where|why|when|what|can i|como|donde|por que|cuando|puedo|cuanto)\b|كيف|اين|لماذا|متى|هل |كم /u
const ACCOUNT_RE = /^(?:voir|view|see|ver|afficher|annuler|cancel|modifier|edit|vider|empty|mon|mes|my|mi|mis|cart|panier|carrito|commandes?|orders?|compras?|pedidos?|عرض|سلة|الغاء|طلباتي)\b|^(?:عرض|سلة|الغاء|طلباتي)/u

// ─── Doute ──────────────────────────────────────────────────────────────────

const STRONG = "\\bcommand(?:e|er|ez|es)\\b|\\bachet|\\bachat|\\bbuy\\b|\\border|\\bpurchase|\\bcompr(?:ar|a|e|o|al)|اشتر|شراء|الشراء"
const STRONG_RE = new RegExp(STRONG, 'u')
const MAYBE_RE = anyOf(
  STRONG,
  "panier|\\bcart\\b|\\bbasket\\b|carrito|\\bcesta\\b|warenkorb|carrello|winkelwagen|sepet|корзин|koszyk|سلة|购物车|カート|장바구니|check ?out|\\bpa(?:y|yer|yez|gar|ga)\\b|دفع|ادفع",
  "\\badopt|\\bcraqu|\\boffr|\\bprofit|\\bobten|\\brecev|\\bprend|\\breserv|\\bessay|\\bfinalis|\\bvalid|\\bregle|\\bje (?:le |la |les )?(?:veux|prends)|\\bl'offre|\\boffre\\b",
  "\\btry\\b|\\bget\\b|\\bgrab|\\bclaim|\\bsnag|\\bsecure\\b|\\bbring it|\\bmake it|\\btake it|\\bmine\\b|\\byours\\b|\\bi (?:want|need)\\b|^start\\b|\\bdeal\\b",
  "\\bpedi|\\bpid[eo]|\\bquiero|\\bconsig|\\baprovech|\\bllev|\\breserva|\\bobten|\\boferta",
  "\\bje (?:fonce|craque|me lance|l[ea]s? (?:garde|prends|veux|adopte))|saute le pas|laisse[rz]? tenter|fai(?:s|tes)[- ](?:toi|vous) plaisir|\\ben avoir une?\\b|\\bsuccomb|\\bchoisi\\p{L}* (?:l[ea]|ce|cette|mon|votre|un) (?:pack|lot|coffret|offre|formule)",
  "\\btreat (?:yourself|myself)|\\bsend me (?:one|mine|two|a)\\b|\\bi'?m in\\b|\\bcount me in|\\b(?:choose|pick|select) (?:your|my|a|the|this) (?:pack|bundle|deal)|\\bbag\\b",
  "\\bencarg|\\bme l[oa]s? (?:quedo|llevo|pido)|\\bl[oa] quiero|\\bdate un capricho|\\bhazte con|\\beleg\\p{L}* (?:el|la|mi|tu|este|un) (?:pack|lote|oferta)",
  "استفد|استفيد|اغتنم|امتلك|ارسل لي|اختر (?:العرض|الباقة|عرض)",
  "اطلب|للطلب|بالطلب|الطلب|اريد|احصل|احجز|خذ|سارع|تسوق",
  `${PRICE}|\\d\\s*%`,
)
const MAX_LABEL = 60

/**
 * Sens d'un texte de bouton. `prominent` : dessiné comme un bouton d'action
 * (fond plein) ; un texte inconnu y est alors un doute, pas un silence.
 */
export function readBuyLabel(raw: string, prominent = false): LabelMeaning {
  const label = normalizeLabel(raw)
  if (!label) return 'other'
  if (KNOWN_BUY_LABELS.has(label) || TEMPLATE_BUY_LABELS.has(label)) return 'buy'
  if (TEMPLATE_OTHER_LABELS.has(label)) return 'other'
  const shown = plain(raw.toLowerCase()).replace(/\s+/g, ' ').trim()
  const text = plain(label)
  if (NEVER_RE.test(text)) return 'other'
  const info = INFO_RE.test(text.replace(COD_RE, ' '))
  if (/[?؟]/u.test(shown)) return STRONG_RE.test(text) && !QUESTION_RE.test(text) ? 'maybe' : 'other'
  if (PAY_ON_DELIVERY_RE.test(text)) return prominent ? 'buy' : 'maybe' // simple lien : peut-être une page d'information
  if (!info && label.length <= MAX_LABEL) {
    const core = normalizeLabel(shown.replace(COD_RE, ' ').trim().replace(PRICE_AROUND_RE, '')).replace(LEAD_RE, '').replace(NOW_RE, '')
    if (core && (BUY_RE.test(core) || BUY_RE.test(text))) return 'buy'
  }
  if (info) return STRONG_RE.test(text) && !ACCOUNT_RE.test(text) ? 'maybe' : 'other'
  if (ACCOUNT_RE.test(text) || QUESTION_RE.test(text)) return 'other'
  if (label.length <= MAX_LABEL && MAYBE_RE.test(shown)) return 'maybe'
  return prominent && label.length > 3 && label.length <= MAX_LABEL && !/^[\d\s]+$/.test(label) ? 'maybe' : 'other'
}
