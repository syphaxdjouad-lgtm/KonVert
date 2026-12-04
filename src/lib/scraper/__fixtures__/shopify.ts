// Fixtures au format de l'endpoint public Shopify /products/<handle>.json
// (champs, types et formats tels que servis par Shopify : prix en string
// décimale, compare_at_price null ou string, images ordonnées par `position`,
// option « Title » / « Default Title » pour un produit sans variante).
// Reconstituées à la main : la boutique du cas prod répond 403 (challenge
// anti-bot) aux requêtes faites depuis le poste de dev le 05/12/2026.

const CDN = 'https://www.leslipfrancais.fr/cdn/shop/files'

export const SHOPIFY_LOT_BOXERS = {
  product: {
    id: 8123456789012,
    title: 'Lot de 7 boxers Marius &amp; Cie',
    handle: 'lot-de-7-boxers-marius',
    vendor: 'Le Slip Français',
    product_type: 'Boxer',
    body_html:
      '<p><strong>Une semaine de boxers fabriqués en France.</strong> Coton peigné doux, ceinture élastique siglée qui ne serre pas.</p>\n' +
      '<ul><li>95 % coton, 5 % élasthanne</li><li>Fabriqué à Romans-sur-Is&egrave;re</li><li>Lavable à 40&nbsp;°C</li></ul>' +
      '<script>window.dataLayer=[]</script><style>.x{color:red}</style>',
    tags: 'boxer, lot',
    variants: [
      { id: 44000000000001, title: 'S', option1: 'S', price: '199.00', compare_at_price: '245.00', available: true },
      { id: 44000000000002, title: 'M', option1: 'M', price: '199.00', compare_at_price: '245.00', available: true },
      { id: 44000000000003, title: 'L', option1: 'L', price: '209.00', compare_at_price: null, available: false },
    ],
    options: [{ id: 1, product_id: 8123456789012, name: 'Taille', position: 1, values: ['S', 'M', 'L'] }],
    images: [
      { id: 3, position: 3, src: `${CDN}/lot7-detail-ceinture.jpg?v=1733300000`, width: 2000, height: 2000 },
      { id: 1, position: 1, src: `${CDN}/lot7-packshot.jpg?v=1733300000`, width: 2000, height: 2000 },
      { id: 2, position: 2, src: `${CDN}/lot7-porte.jpg?v=1733300000`, width: 1600, height: 2000 },
    ],
    image: { id: 1, position: 1, src: `${CDN}/lot7-packshot.jpg?v=1733300000` },
  },
}

export const SHOPIFY_SINGLE_VARIANT = {
  product: {
    id: 7000000000001,
    title: 'Bougie parfumée Figuier',
    handle: 'bougie-figuier',
    body_html: '<p>Cire de soja, 40 heures de combustion.</p>',
    variants: [{ id: 41000000000001, title: 'Default Title', price: '32.00', compare_at_price: '32.00' }],
    options: [{ name: 'Title', position: 1, values: ['Default Title'] }],
    images: [{ id: 9, position: 1, src: '//cdn.shopify.com/s/files/1/0123/4567/products/bougie.jpg?v=1700000000' }],
    image: null,
  },
}
