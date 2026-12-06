import type { Metadata } from 'next'
import { generateMetadata } from '@/lib/metadata'
import { TEMPLATE_COUNT } from '@/lib/templates/count'

export const metadata: Metadata = generateMetadata({
  title: 'Fonctionnalités — Génération IA de pages produit',
  description:
    `Découvrez toutes les fonctionnalités KONVERT : génération de pages produit par IA en moins d’une minute, ${TEMPLATE_COUNT} templates haute conversion et intégration Shopify / WooCommerce.`,
  path: '/features',
})

export default function FeaturesLayout({ children }: { children: React.ReactNode }) {
  return children
}
