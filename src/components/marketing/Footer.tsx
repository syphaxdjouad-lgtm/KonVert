'use client'

import React from 'react'
import Link from 'next/link'
import { Sparkles } from 'lucide-react'
import TrustBadges from './TrustBadges'

const COLS = [
  {
    title: 'Produit',
    links: [
      { label: 'Fonctionnalités',  href: '/features' },
      { label: 'Templates',        href: '/templates' },
      { label: 'Tarifs',           href: '/pricing' },
      { label: 'Essai gratuit',    href: '/essai' },
      { label: 'Changelog',        href: '/changelog' },
    ],
  },
  {
    title: 'Ressources',
    links: [
      { label: 'Blog',             href: '/blog' },
      { label: 'Documentation',    href: '/docs' },
      { label: 'Intégrations',     href: '/integrations' },
      { label: 'API',              href: '/api-docs' },
      { label: 'Status',           href: '/status' },
    ],
  },
  {
    title: 'Services',
    links: [
      { label: 'Audit SEO',        href: '/services#seo' },
      { label: 'Suivi & Reporting',href: '/services#reporting' },
      { label: 'Coaching e-com',   href: '/services#coaching' },
      { label: 'Pack Agence',      href: '/agence' },
      { label: 'Contact',          href: '/contact' },
    ],
  },
  {
    title: 'Entreprise',
    links: [
      { label: 'À propos',         href: '/about' },
      { label: 'CGU',              href: '/legal/cgu' },
      { label: 'CGV',              href: '/legal/cgv' },
      { label: 'Confidentialité',  href: '/legal/privacy' },
      { label: 'Pourquoi ce message ?', href: '/pourquoi-ce-message' },
      { label: 'Mentions légales', href: '/legal/mentions' },
      { label: 'Cookies',          href: '/legal/cookies' },
    ],
  },
]

const SOCIALS: { icon: React.ElementType; href: string; label: string }[] = []

export default function Footer() {
  return (
    <footer style={{ background: '#08080f' }}>

      {/* Section principale */}
      <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-16 pb-10">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8">

          {/* Brand */}
          <div className="col-span-2 md:col-span-1 pr-4">
            <Link href="/" className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-xl flex items-center justify-center"
                   style={{ background: 'linear-gradient(135deg, #5B47F5, #8b77ff)' }}>
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <span className="font-black text-lg text-white tracking-tight">Konvert</span>
            </Link>
            <p className="text-sm font-semibold leading-snug mb-2" style={{ color: '#d0d0e8' }}>
              Tes produits méritent des pages qui vendent.
            </p>
            <p className="text-sm leading-relaxed mb-6" style={{ color: '#6b6b8a' }}>
              Génère ta fiche produit et ta landing page optimisées en moins d’une minute — prêtes à coller sur Shopify ou WooCommerce.
            </p>
            <div className="flex items-center gap-3">
              {SOCIALS.map(({ icon: Icon, href, label }) => (
                <a
                  key={label}
                  href={href}
                  aria-label={label}
                  className="w-8 h-8 rounded-lg flex items-center justify-center transition-all hover:scale-110"
                  style={{ background: '#ffffff12', color: '#8b8baa' }}
                  onMouseEnter={e => {
                    ;(e.currentTarget as HTMLElement).style.background = '#5B47F520'
                    ;(e.currentTarget as HTMLElement).style.color = '#8b77ff'
                  }}
                  onMouseLeave={e => {
                    ;(e.currentTarget as HTMLElement).style.background = '#ffffff12'
                    ;(e.currentTarget as HTMLElement).style.color = '#8b8baa'
                  }}
                >
                  <Icon className="w-3.5 h-3.5" />
                </a>
              ))}
            </div>
          </div>

          {/* Colonnes de liens */}
          {COLS.map((col) => (
            <div key={col.title}>
              <p className="text-xs font-bold uppercase tracking-widest mb-4" style={{ color: '#5B47F5' }}>
                {col.title}
              </p>
              <ul className="space-y-2.5">
                {col.links.map(({ label, href }) => (
                  <li key={label}>
                    <Link
                      href={href}
                      className="text-sm transition-colors"
                      style={{ color: '#6b6b8a' }}
                      onMouseEnter={e => ((e.target as HTMLElement).style.color = '#d0d0e8')}
                      onMouseLeave={e => ((e.target as HTMLElement).style.color = '#6b6b8a')}
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Trust badges */}
        <div className="mt-10 pt-8" style={{ borderTop: '1px solid #ffffff0a' }}>
          <TrustBadges dark />
        </div>

        {/* Divider */}
        <div className="mt-6 pt-6 border-t flex flex-col sm:flex-row items-center justify-between gap-3" style={{ borderColor: '#ffffff0a' }}>
          <p className="text-xs" style={{ color: '#4a4a66' }}>
            © 2026 KONVERT · Édité par Luna Corporation LTD (UK). Tous droits réservés.
          </p>
          <p className="text-xs" style={{ color: '#4a4a66' }}>
            Propulsé par{' '}
            <span style={{ color: '#8b77ff' }}>l&apos;IA</span>
          </p>
        </div>
      </div>
    </footer>
  )
}
