import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Space_Grotesk } from 'next/font/google'
import { Toaster } from '@/components/ui/sonner'
import CrispChat from '@/components/CrispChat'
import Pixels from '@/components/tracking/Pixels'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { PostHogProvider } from '@/providers/PostHogProvider'
import { PostHogPageView } from '@/components/PostHogPageView'
import { Suspense } from 'react'
import { organizationSchema, softwareApplicationSchema, jsonLd } from '@/lib/schema'

const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], weight: ['400','500','600','700'], variable: '--font-space-grotesk' })

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://konvertpilot.com'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#5B47F5',
}

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    template: '%s | KONVERT',
    default: 'KONVERT — Tes produits méritent des pages qui vendent',
  },
  description:
    'Génère ta fiche produit et landing page optimisées en moins d’une minute. SEO, mobile, conversion — prêt à copier-coller sur ta boutique Shopify.',
  keywords: ['landing page', 'dropshipping', 'shopify', 'woocommerce', 'conversion', 'IA', 'aliexpress', 'amazon', 'fiche produit'],
  openGraph: {
    title: 'KONVERT — Tes produits méritent des pages qui vendent',
    description:
      'Génère ta fiche produit et landing page optimisées en moins d’une minute. SEO, mobile, conversion — prêt à copier-coller sur ta boutique Shopify.',
    type: 'website',
    siteName: 'KONVERT',
    images: [{ url: `${APP_URL}/opengraph-image`, width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'KONVERT — Tes produits méritent des pages qui vendent',
    description:
      'Génère ta fiche produit et landing page optimisées en moins d’une minute. SEO, mobile, conversion — prêt à copier-coller sur ta boutique Shopify.',
    images: [`${APP_URL}/opengraph-image`],
  },
  icons: {
    icon: [
      { url: '/favicon.ico', type: 'image/x-icon', sizes: '16x16 32x32 48x48' },
      { url: '/icon.svg', type: 'image/svg+xml' },
      // Google Search affiche le favicon en multiple de 48 px : on lui donne du net.
      { url: '/favicon.png', type: 'image/png', sizes: '48x48' },
      { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
    ],
    apple: [
      { url: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  manifest: '/site.webmanifest',
  // Pas de canonical ici : hérité par toutes les pages, il pointait chacune
  // vers la home. Chaque page déclare le sien (cf. lib/metadata.ts).
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className="h-full antialiased" data-scroll-behavior="smooth">
      <head>
        {/* Schema.org JSON-LD globaux : Organization + SoftwareApplication.
            Indexés par Google AI Overviews, ChatGPT search, Perplexity. */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(organizationSchema) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(softwareApplicationSchema()) }}
        />
      </head>
      <body className={`min-h-full flex flex-col ${spaceGrotesk.variable}`}>
          <PostHogProvider>
            <Suspense>
              <PostHogPageView />
            </Suspense>
            {children}
            <CrispChat />
          </PostHogProvider>
          <Toaster richColors position="top-center" />
          <Pixels />
          <Analytics />
          <SpeedInsights />
        </body>
    </html>
  );
}
