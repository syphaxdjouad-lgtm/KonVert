import type { SectionKey } from '@/lib/templates/sections'

// Single source of French labels for editor sections (list, overlay, side
// panels). Typed against SectionKey so a new section cannot ship without a
// label and fall back to its raw key in the UI.
const LABELS = {
  social_proof_bar:      'Bandeau de preuve sociale',
  story:                 'Histoire (PAS)',
  target_audience:       "Pour qui c'est",
  features:              'Caractéristiques',
  gallery:               'Galerie produit',
  unique_mechanism:      'Mécanisme unique',
  how_it_works:          'Comment ça marche',
  before_after:          'Avant / Après',
  comparison:            'Comparaison',
  competitor_comparison: 'Face à la concurrence',
  testimonials:          'Témoignages',
  press_mentions:        'Mentions presse',
  founder_note:          'Mot du fondateur',
  value_stack:           'Récapitulatif de la valeur',
  bonuses:               'Bonus',
  guarantee:             'Garantie',
  trust_badges_payment:  'Badges de paiement',
  risk_reversal:         'Réassurance',
  objections:            'Objections',
  community_callout:     'Communauté',
  final_pitch:           'Argumentaire final',
} satisfies Record<SectionKey, string>

export const SECTION_LABELS: Record<string, string> = LABELS

export function getSectionLabel(key: string): string {
  return SECTION_LABELS[key] ?? key
}
