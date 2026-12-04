// Store Builder — lignes affichées sur /pricing (cartes + comparatif).
//
// Dérivées de PLAN_LIMITS pour ne jamais promettre plus que ce que le code
// autorise (agency = 99 boutiques, pas "illimité"). Aucune promesse de
// résultat, aucun chiffre de performance (règle R5 / art. L122-1).
// Renvoie null tant que le module est masqué : rien n'est annoncé avant
// d'être activable.

import { PLAN_LIMITS } from '@/types'
import { isStoreBuilderEnabled } from './flag'

export interface StoreBuilderPricingLines {
  pro: string
  agency: string
}

function storesLabel(max: number): string {
  if (max === 1) return '1 boutique Shopify complète'
  return `Jusqu'à ${max} boutiques Shopify`
}

export function getStoreBuilderPricingLines(): StoreBuilderPricingLines | null {
  if (!isStoreBuilderEnabled()) return null
  return {
    pro: storesLabel(PLAN_LIMITS.pro.storeBuilderStores),
    agency: storesLabel(PLAN_LIMITS.agency.storeBuilderStores),
  }
}
