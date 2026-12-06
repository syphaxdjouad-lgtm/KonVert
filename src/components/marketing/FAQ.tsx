'use client'

import { useState } from 'react'
import { Plus, Minus } from 'lucide-react'
import { safeJsonLd } from '@/lib/security/json-ld'
import { PLAN_MONTHLY_PRICE_EUR, costPerPage } from '@/lib/plan-limits-copy'
import { PLAN_LIMITS } from '@/types'

const FAQ_ITEMS = [
  {
    question: 'Est-ce que KONVERT fonctionne avec Shopify ?',
    answer:
      "Oui, KONVERT s'intègre directement avec Shopify via OAuth. En un clic, tu connectes ta boutique et tu publies tes pages produit générées directement dans ton store, sans copier-coller ni compétences techniques.",
  },
  {
    question: 'Combien de temps pour créer ma première page ?',
    answer:
      "Moins d’une minute. Tu colles l'URL de ton produit — Shopify, Amazon, ton fournisseur — l'IA génère le titre accrocheur, la description optimisée, les arguments de vente et le design. Ta page est prête avant la fin de ton café.",
  },
  {
    question: 'Est-ce que je peux essayer avant de payer ?',
    answer:
      'Absolument. KONVERT te permet de générer 1 page produit gratuitement, sans carte bancaire. Tu vois le résultat immédiatement avant de décider si tu passes à un plan payant.',
  },
  {
    question: 'Quelle est la différence avec un freelance ou Fiverr ?',
    answer:
      `Avec un freelance, il faut lui expliquer ton produit, valider les maquettes et faire des allers-retours, et le délai comme le prix dépendent de son planning. KONVERT génère la page dès que tu colles l'URL, à toute heure. À quota plein, une page revient à environ ${costPerPage('starter')} en Starter (${PLAN_MONTHLY_PRICE_EUR.starter} € pour ${PLAN_LIMITS.starter.pages} pages) et ${costPerPage('pro')} en Pro (${PLAN_MONTHLY_PRICE_EUR.pro} € pour ${PLAN_LIMITS.pro.pages} pages). Et si tu veux modifier, tu regénères.`,
  },
  {
    question: 'Puis-je annuler à tout moment ?',
    answer:
      "Oui, sans condition. Tu peux annuler ton abonnement en 1 clic depuis ton dashboard, à tout moment. Aucune période d'engagement, aucun frais de résiliation. Tu gardes accès jusqu'à la fin de ta période déjà payée.",
  },
  {
    // Volontairement en dernière position — cf. `06-ZARA-reecriture-hero-pricing.md`
    // Section 3.4 note finale : cette question reste utile pour le trafic
    // débutant résiduel, mais ne doit jamais occuper une position de vente
    // principale sur un site repositionné pro/DTC.
    question: 'KONVERT est-il adapté aux débutants ?',
    answer:
      "Oui. Aucune compétence en design, copywriting ou code n'est nécessaire pour générer une page. Si tu sais coller une URL, tu sais utiliser KONVERT.",
  },
]

export default function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  const toggle = (index: number) => {
    setOpenIndex(openIndex === index ? null : index)
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }

  return (
    <section className="py-20 bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />

      <div className="max-w-3xl mx-auto px-5 sm:px-8">
        {/* Header */}
        <div className="text-center mb-12">
          <p className="text-xs font-bold uppercase tracking-widest text-[#5B47F5] mb-3">
            Questions fréquentes
          </p>
          <h2 className="text-3xl sm:text-4xl font-black text-gray-900 leading-tight">
            Tout ce que tu veux savoir,{' '}
            <span className="text-[#5B47F5]">sans te noyer.</span>
          </h2>
        </div>

        {/* Accordion */}
        <div className="space-y-3">
          {FAQ_ITEMS.map((item, index) => {
            const isOpen = openIndex === index

            return (
              <div
                key={index}
                className="border rounded-2xl overflow-hidden transition-all duration-200"
                style={{
                  borderColor: isOpen ? 'rgba(91,71,245,0.3)' : '#e5e7eb',
                  background: isOpen ? 'rgba(91,71,245,0.02)' : '#fff',
                }}
              >
                <button
                  onClick={() => toggle(index)}
                  className="w-full flex items-center justify-between gap-4 px-6 py-5 text-left"
                  aria-expanded={isOpen}
                >
                  <span
                    className="font-semibold text-sm sm:text-base leading-snug"
                    style={{ color: isOpen ? '#5B47F5' : '#111827' }}
                  >
                    {item.question}
                  </span>
                  <span
                    className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-colors"
                    style={{
                      background: isOpen ? '#5B47F5' : '#f3f4f6',
                      color: isOpen ? '#fff' : '#6b7280',
                    }}
                  >
                    {isOpen ? <Minus className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  </span>
                </button>

                {/* Animated answer */}
                <div
                  style={{
                    maxHeight: isOpen ? '400px' : '0',
                    opacity: isOpen ? 1 : 0,
                    overflow: 'hidden',
                    transition: 'max-height 0.35s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.25s ease',
                  }}
                >
                  <p className="px-6 pb-5 text-sm text-gray-500 leading-relaxed">
                    {item.answer}
                  </p>
                </div>
              </div>
            )
          })}
        </div>

        {/* CTA bas */}
        <p className="text-center text-sm text-gray-400 mt-8">
          Tu as une autre question ?{' '}
          <a href="mailto:contact@konvertpilot.com" className="text-[#5B47F5] font-semibold hover:underline">
            Écris-nous
          </a>
        </p>
      </div>
    </section>
  )
}
