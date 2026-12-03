import type { Metadata } from 'next'
import { generateMetadata } from '@/lib/metadata'
import { TEMPLATE_COUNT } from '@/lib/templates/count'

export const metadata: Metadata = generateMetadata({
  title: 'Fonctionnalités — Génération IA, A/B Testing',
  description:
    `Découvrez toutes les fonctionnalités KONVERT : génération de pages produit par IA en 30s, ${TEMPLATE_COUNT} templates haute conversion, A/B testing, analytics temps réel et intégration Shopify / WooCommerce.`,
  path: '/features',
})

export default function FeaturesLayout({ children }: { children: React.ReactNode }) {
  return children
}
