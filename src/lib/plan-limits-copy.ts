// Libellés marketing des quotas, dérivés de PLAN_LIMITS : la page de vente
// ne peut pas annoncer plus que ce que le code autorise (règle R5 / L122-1).
import { PLAN_LIMITS, type PlanType } from '@/types'

/** 9999 → "9 999" (espace insécable, typographie FR). */
export function formatCount(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

export function pagesPerMonth(plan: PlanType): string {
  return `${formatCount(PLAN_LIMITS[plan].pages)} pages / mois`
}

export function connectedStores(plan: PlanType): string {
  const n = PLAN_LIMITS[plan].stores
  return `${formatCount(n)} store${n > 1 ? 's' : ''} connecté${n > 1 ? 's' : ''}`
}
