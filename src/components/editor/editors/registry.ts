// Registry centralisé des 21 section editors (chantier C2 — D2 reco ANNA).
// Chaque entry déclare les groupes + fields éditables pour une SectionKey.
//
// Conventions :
// - field.target='data' (défaut) → mute landingData via updateSectionField
// - field.target='visualSettings' → mute visualSettings via updateVisualSetting
// - field.key nested paths supportés : "features.0.title"

import type { FieldDef, SectionSchema } from './schemas'
import type { SectionKey } from '@/lib/templates/sections'

const STYLE_GROUP_PADDING_BG_ALIGN = {
  title: 'Style',
  fields: [
    { key: 'padding', type: 'density' as const, label: 'Densité', target: 'visualSettings' as const },
    { key: 'bgColor', type: 'color' as const, label: 'Fond', target: 'visualSettings' as const },
    { key: 'alignment', type: 'select' as const, label: 'Alignement', target: 'visualSettings' as const, options: [
      { value: 'left', label: 'Gauche' },
      { value: 'center', label: 'Centre' },
      { value: 'right', label: 'Droite' },
    ] },
  ],
}

const STYLE_GROUP_PADDING_ONLY = {
  title: 'Style',
  fields: [
    { key: 'padding', type: 'density' as const, label: 'Densité', target: 'visualSettings' as const },
  ],
}

export const RATING_OPTIONS = [
  { value: '5', label: '5 étoiles' },
  { value: '4', label: '4 étoiles' },
  { value: '3', label: '3 étoiles' },
  { value: '2', label: '2 étoiles' },
  { value: '1', label: '1 étoile' },
]

const PAYMENT_OPTIONS = [
  { value: 'visa', label: 'Visa' },
  { value: 'mastercard', label: 'Mastercard' },
  { value: 'amex', label: 'American Express' },
  { value: 'paypal', label: 'PayPal' },
  { value: 'apple_pay', label: 'Apple Pay' },
  { value: 'google_pay', label: 'Google Pay' },
  { value: 'klarna', label: 'Klarna' },
  { value: 'alma', label: 'Alma' },
]

/** Champs d'une liste, répétés pour `count` éléments. */
export function repeat(count: number, build: (i: number, n: number) => FieldDef[]): FieldDef[] {
  return Array.from({ length: count }, (_, i) => build(i, i + 1)).flat()
}

// Les clés suivent LandingPageData (types/index.ts) et ce que lit
// lib/templates/sections.ts. Un champ sans effet sur la page n'a pas sa place
// ici : test « chaque champ affiché modifie l'export ».
export const SECTION_REGISTRY: SectionSchema[] = [
  {
    sectionKey: 'social_proof_bar',
    groups: [{
      title: 'Contenu',
      fields: [
        { key: 'social_proof.customers', type: 'text', label: 'Nombre de clients (ex : 12 540)' },
        { key: 'social_proof.rating', type: 'text', label: 'Note (ex : 4,8/5)' },
        { key: 'social_proof.sold', type: 'text', label: 'Nombre de ventes' },
      ],
    }],
  },
  {
    sectionKey: 'story',
    groups: [{
      title: 'Contenu',
      fields: [
        { key: 'story.problem', type: 'textarea', label: 'Problème' },
        { key: 'story.agitation', type: 'textarea', label: 'Conséquence' },
        { key: 'story.solution', type: 'textarea', label: 'Solution' },
        { key: 'story.transformation', type: 'textarea', label: 'Transformation' },
      ],
    }, STYLE_GROUP_PADDING_BG_ALIGN],
  },
  {
    sectionKey: 'target_audience',
    groups: [{
      title: 'Contenu',
      fields: repeat(3, (i, n) => [
        { key: `target_audience.${i}.profile`, type: 'text', label: `Profil ${n}` },
        { key: `target_audience.${i}.pain`, type: 'textarea', label: `Douleur ${n}` },
      ]),
    }, STYLE_GROUP_PADDING_ONLY],
  },
  {
    sectionKey: 'features',
    groups: [{
      title: 'Contenu',
      fields: repeat(6, (i, n) => [
        { key: `features.${i}.title`, type: 'text', label: `Atout ${n} — titre` },
        { key: `features.${i}.description`, type: 'textarea', label: `Atout ${n} — description` },
      ]),
    }, STYLE_GROUP_PADDING_BG_ALIGN],
  },
  {
    sectionKey: 'gallery',
    groups: [{
      title: 'Images',
      fields: repeat(8, (i, n) => [{ key: `images.${i}`, type: 'image', label: `Image ${n}` }]),
    }, STYLE_GROUP_PADDING_ONLY],
  },
  {
    sectionKey: 'unique_mechanism',
    groups: [{
      title: 'Contenu',
      fields: [
        { key: 'unique_mechanism.name', type: 'text', label: 'Nom' },
        { key: 'unique_mechanism.description', type: 'textarea', label: 'Description' },
        { key: 'unique_mechanism.proof', type: 'textarea', label: 'Preuve' },
      ],
    }, STYLE_GROUP_PADDING_BG_ALIGN],
  },
  {
    sectionKey: 'how_it_works',
    groups: [{
      title: 'Étapes',
      fields: repeat(5, (i, n) => [
        { key: `how_it_works.${i}.title`, type: 'text', label: `Étape ${n} — titre` },
        { key: `how_it_works.${i}.description`, type: 'textarea', label: `Étape ${n} — description` },
      ]),
    }, STYLE_GROUP_PADDING_ONLY],
  },
  {
    sectionKey: 'before_after',
    groups: [{
      title: 'Contenu',
      fields: repeat(4, (i, n) => [
        { key: `before_after.${i}.before`, type: 'textarea', label: `Avant ${n}` },
        { key: `before_after.${i}.after`, type: 'textarea', label: `Après ${n}` },
      ]),
    }],
  },
  {
    sectionKey: 'comparison',
    groups: [
      {
        title: 'Sans le produit',
        fields: [
          { key: 'comparison.without_title', type: 'text', label: 'Titre' },
          ...repeat(5, (i, n) => [{ key: `comparison.without.${i}`, type: 'text', label: `Point ${n}` }]),
        ],
      },
      {
        title: 'Avec le produit',
        fields: [
          { key: 'comparison.with_title', type: 'text', label: 'Titre' },
          ...repeat(5, (i, n) => [{ key: `comparison.with.${i}`, type: 'text', label: `Point ${n}` }]),
        ],
      },
      STYLE_GROUP_PADDING_BG_ALIGN,
    ],
  },
  {
    sectionKey: 'competitor_comparison',
    groups: [
      {
        title: 'Colonnes',
        fields: [
          { key: 'competitor_comparison.us.name', type: 'text', label: 'Ton produit' },
          { key: 'competitor_comparison.them.0.name', type: 'text', label: 'Alternative 1' },
          { key: 'competitor_comparison.them.1.name', type: 'text', label: 'Alternative 2' },
        ],
      },
      {
        title: 'Critères (oui, non ou un texte court)',
        fields: repeat(6, (i, n) => [
          { key: `competitor_comparison.criteria.${i}`, type: 'text', label: `Critère ${n}` },
          { key: `competitor_comparison.us.values.${i}`, type: 'text', label: `Critère ${n} — ton produit` },
          { key: `competitor_comparison.them.0.values.${i}`, type: 'text', label: `Critère ${n} — alternative 1` },
          { key: `competitor_comparison.them.1.values.${i}`, type: 'text', label: `Critère ${n} — alternative 2` },
        ]),
      },
      STYLE_GROUP_PADDING_ONLY,
    ],
  },
  {
    sectionKey: 'testimonials',
    groups: [{
      title: 'Avis',
      fields: repeat(6, (i, n) => [
        { key: `testimonials.${i}.name`, type: 'text', label: `Avis ${n} — nom` },
        { key: `testimonials.${i}.text`, type: 'textarea', label: `Avis ${n} — texte` },
        { key: `testimonials.${i}.rating`, type: 'select', label: `Avis ${n} — note`, options: RATING_OPTIONS, valueType: 'number' },
      ]),
    }, STYLE_GROUP_PADDING_ONLY],
  },
  {
    sectionKey: 'press_mentions',
    groups: [{
      title: 'Mentions presse',
      fields: repeat(6, (i, n) => [{ key: `press_mentions.${i}`, type: 'text', label: `Mention ${n}` }]),
    }],
  },
  {
    sectionKey: 'founder_note',
    groups: [{
      title: 'Contenu',
      fields: [
        { key: 'founder_note.name', type: 'text', label: 'Nom du fondateur' },
        { key: 'founder_note.role', type: 'text', label: 'Rôle' },
        { key: 'founder_note.message', type: 'textarea', label: 'Message', rows: 6 },
      ],
    }],
  },
  {
    sectionKey: 'value_stack',
    groups: [{
      title: 'Contenu',
      fields: [
        ...repeat(6, (i, n) => [
          { key: `value_stack.items.${i}.label`, type: 'text', label: `Ligne ${n} — contenu` },
          { key: `value_stack.items.${i}.value`, type: 'text', label: `Ligne ${n} — valeur` },
        ]),
        { key: 'value_stack.total', type: 'text', label: 'Valeur totale', helpText: 'Le prix payé et l’économie se calculent depuis le prix du produit.' },
      ],
    }],
  },
  {
    sectionKey: 'bonuses',
    groups: [{
      title: 'Bonus',
      fields: repeat(4, (i, n) => [
        { key: `bonuses.${i}.title`, type: 'text', label: `Bonus ${n} — titre` },
        { key: `bonuses.${i}.description`, type: 'textarea', label: `Bonus ${n} — description` },
        { key: `bonuses.${i}.value`, type: 'text', label: `Bonus ${n} — valeur` },
      ]),
    }],
  },
  {
    sectionKey: 'guarantee',
    groups: [{
      title: 'Contenu',
      fields: [
        { key: 'guarantee.title', type: 'text', label: 'Titre' },
        { key: 'guarantee.description', type: 'textarea', label: 'Description' },
        { key: 'guarantee.duration', type: 'text', label: 'Durée (ex: 30 jours)' },
      ],
    }, STYLE_GROUP_PADDING_BG_ALIGN],
  },
  {
    sectionKey: 'trust_badges_payment',
    groups: [
      {
        title: 'Moyens de paiement',
        fields: [{ key: 'payment_methods', type: 'multi', label: 'Moyens acceptés', options: PAYMENT_OPTIONS, helpText: 'Coche uniquement ceux que ta boutique accepte.' }],
      },
      {
        title: 'Style',
        fields: STYLE_GROUP_PADDING_BG_ALIGN.fields.filter(f => f.key === 'alignment'),
      },
    ],
  },
  {
    sectionKey: 'risk_reversal',
    groups: [{
      title: 'Contenu',
      fields: repeat(4, (i, n) => [
        { key: `risk_reversal.${i}.title`, type: 'text', label: `Argument ${n} — titre` },
        { key: `risk_reversal.${i}.description`, type: 'textarea', label: `Argument ${n} — description` },
      ]),
    }],
  },
  {
    sectionKey: 'objections',
    groups: [{
      title: 'Objections',
      fields: repeat(6, (i, n) => [
        { key: `objections.${i}.objection`, type: 'text', label: `Objection ${n}` },
        { key: `objections.${i}.response`, type: 'textarea', label: `Réponse ${n}` },
      ]),
    }],
  },
  {
    sectionKey: 'community_callout',
    groups: [{
      title: 'Contenu',
      fields: [
        { key: 'community_callout.title', type: 'text', label: 'Titre' },
        { key: 'community_callout.description', type: 'textarea', label: 'Description' },
        { key: 'community_callout.cta', type: 'text', label: 'Texte du bouton' },
      ],
    }],
  },
  {
    sectionKey: 'final_pitch',
    groups: [{
      title: 'Contenu',
      fields: [
        { key: 'final_pitch', type: 'textarea', label: 'Texte', rows: 5, helpText: 'Le texte du bouton se règle dans « Produit ».' },
      ],
    }, STYLE_GROUP_PADDING_BG_ALIGN],
  },
]

// Helper : lookup schema by sectionKey
export function getSectionSchema(sectionKey: SectionKey): SectionSchema | undefined {
  return SECTION_REGISTRY.find(s => s.sectionKey === sectionKey)
}
