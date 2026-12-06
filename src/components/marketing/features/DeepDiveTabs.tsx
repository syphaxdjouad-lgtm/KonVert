'use client'

import { useState } from 'react'
import { UI_LANG_COUNT } from '@/lib/i18n/languages'

type DeepDiveTab = {
  id: string
  label: string
  icon: null
  title: string
  desc: string
  steps: { num: string; title: string; detail: string }[]
  metrics: { value: string; label: string }[]
}

const DEEP_DIVE_TABS: DeepDiveTab[] = [
  {
    id: 'ia',
    label: 'Génération IA',
    icon: null,
    title: 'Comment fonctionne la génération IA ?',
    desc: "KONVERT utilise un moteur IA spécialisé dans le copywriting e-commerce. En analysant ton URL produit, il extrait les informations clés et génère un copy optimisé pour la conversion.",
    steps: [
      { num: '1', title: 'Tu colles l\'URL produit', detail: 'KONVERT scrape automatiquement le titre, les images, le prix, la description et les avis.' },
      { num: '2', title: 'L\'IA analyse et génère', detail: 'Le moteur IA identifie les arguments de vente clés, les objections possibles et rédige une page complète en moins d’une minute.' },
      { num: '3', title: 'Tu personnalises et publies', detail: 'Édite chaque bloc dans le builder, choisis un template et publie en 1 clic sur ta boutique.' },
    ],
    metrics: [
      { value: '< 1 min', label: 'Temps moyen de génération' },
      { value: '1 clic', label: 'Publication sur ta boutique' },
      { value: String(UI_LANG_COUNT), label: 'Langues supportées' },
    ],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    icon: null,
    title: 'Des statistiques simples sur chaque page',
    desc: "Chaque page publiée sur ta boutique depuis KONVERT mesure ses vues, ses clics sur les boutons d'achat et jusqu'où les visiteurs la font défiler. Tu vois quelle page retient l'attention et à quel endroit les visiteurs s'arrêtent.",
    steps: [
      { num: '1', title: 'Tracking automatique à l\'installation', detail: 'Dès que ta page est publiée, KONVERT commence à collecter les données. Aucun tag Google Analytics à configurer.' },
      { num: '2', title: 'Tableau de bord par page', detail: 'Vues, clics sur les boutons d’achat, taux de clic et défilement à 25, 50, 75 et 100 %, avec l’évolution jour par jour sur 30 jours.' },
      { num: '3', title: 'Rapport PDF à télécharger', detail: 'Depuis l’espace agence, tu télécharges un rapport PDF par client quand tu en as besoin.' },
    ],
    metrics: [
      { value: '4', label: 'Mesures par page' },
      { value: '30 j', label: 'Historique jour par jour' },
      { value: 'PDF', label: 'Rapport à télécharger' },
    ],
  },
]

export default function DeepDiveTabs() {
  const [activeTab, setActiveTab] = useState('ia')
  const currentTab = DEEP_DIVE_TABS.find(t => t.id === activeTab)!

  return (
    <>
      {/* Tabs */}
      <div className="reveal flex gap-2 justify-center mb-10 flex-wrap">
        {DEEP_DIVE_TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-5 py-2.5 rounded-full text-sm font-semibold transition-all duration-200 ${
              activeTab === tab.id
                ? 'text-white shadow-lg'
                : 'text-gray-600 bg-white border border-gray-200 hover:border-[#5B47F5]/40 hover:text-[#5B47F5]'
            }`}
            style={activeTab === tab.id ? { background: 'linear-gradient(135deg, #5B47F5, #7c6af7)', boxShadow: '0 4px 14px rgba(91,71,245,0.3)' } : {}}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="reveal delay-1 bg-white rounded-3xl border border-gray-100 p-8 shadow-sm">
        <h3 className="text-2xl font-black text-gray-900 mb-3">{currentTab.title}</h3>
        <p className="text-gray-600 leading-relaxed mb-8 max-w-2xl">{currentTab.desc}</p>

        {/* Steps */}
        <div className="grid sm:grid-cols-3 gap-6 mb-8">
          {currentTab.steps.map((step) => (
            <div key={step.num} className="relative">
              <div className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-black mb-3"
                   style={{ background: 'linear-gradient(135deg, #5B47F5, #7c6af7)' }}>
                {step.num}
              </div>
              <h4 className="font-bold text-gray-900 mb-1.5 text-sm">{step.title}</h4>
              <p className="text-xs text-gray-500 leading-relaxed">{step.detail}</p>
            </div>
          ))}
        </div>

        {/* Métriques */}
        <div className="flex gap-6 pt-6 border-t border-gray-100 flex-wrap">
          {currentTab.metrics.map((m) => (
            <div key={m.label} className="text-center">
              <p className="text-2xl font-black text-[#5B47F5]">{m.value}</p>
              <p className="text-xs text-gray-400">{m.label}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
