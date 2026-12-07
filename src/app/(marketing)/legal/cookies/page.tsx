import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Politique de cookies',
  description:
    "Politique de cookies de KONVERT : cookies nécessaires, cookies d'analyse et cookies tiers déposés seulement avec ton accord, et comment changer ton choix.",
  alternates: { canonical: '/legal/cookies' },
}

export default function CookiesPage() {
  return (
    <>
      <section className="pt-32 pb-14" style={{ background: 'linear-gradient(135deg, #08080f 0%, #0f0f2e 100%)' }}>
        <div className="max-w-3xl mx-auto px-5 sm:px-8 text-center">
          <h1 className="text-3xl sm:text-4xl font-black text-white mb-4">Politique de cookies</h1>
          <p className="text-sm" style={{ color: '#8b8baa' }}>Dernière mise à jour : 22 avril 2026</p>
        </div>
      </section>

      <section className="py-16 bg-white">
        <div className="max-w-3xl mx-auto px-5 sm:px-8">

          <H2 first>1. Qu&apos;est-ce qu&apos;un cookie ?</H2>
          <P>
            Un cookie est un petit fichier texte déposé sur votre appareil (ordinateur, tablette, smartphone)
            lors de la visite d&apos;un site web. Les cookies permettent au site de reconnaître votre appareil et de
            mémoriser certaines informations relatives à votre visite, comme vos préférences ou votre statut de connexion.
          </P>

          <H2>2. Cookies utilisés par Konvert</H2>

          <h3 className="text-base font-semibold text-gray-800 mb-3 mt-4">Cookies strictement nécessaires</h3>
          <P>Ces cookies sont indispensables au fonctionnement du site. Ils ne peuvent pas être désactivés.</P>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm text-gray-600 border-collapse">
              <thead>
                <tr className="border-b-2 border-gray-200">
                  <th className="text-left py-3 pr-4 font-bold text-gray-900">Cookie</th>
                  <th className="text-left py-3 pr-4 font-bold text-gray-900">Finalité</th>
                  <th className="text-left py-3 font-bold text-gray-900">Durée</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['sb-access-token', 'Authentification Supabase', 'Session'],
                  ['sb-refresh-token', 'Renouvellement de session', '7 jours'],
                  ['cookie-consent', 'Mémorisation de votre choix cookies', '12 mois'],
                ].map(([name, purpose, dur]) => (
                  <tr key={name} className="border-b border-gray-100">
                    <td className="py-3 pr-4 font-mono text-xs">{name}</td>
                    <td className="py-3 pr-4">{purpose}</td>
                    <td className="py-3">{dur}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold text-gray-800 mb-3">Cookies de performance et d&apos;analyse</h3>
          <P>
            Ces cookies nous aident à comprendre comment les visiteurs utilisent le site afin d&apos;améliorer notre service.
            Ils sont déposés uniquement avec votre consentement.
          </P>
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-sm text-gray-600 border-collapse">
              <thead>
                <tr className="border-b-2 border-gray-200">
                  <th className="text-left py-3 pr-4 font-bold text-gray-900">Cookie</th>
                  <th className="text-left py-3 pr-4 font-bold text-gray-900">Fournisseur</th>
                  <th className="text-left py-3 pr-4 font-bold text-gray-900">Finalité</th>
                  <th className="text-left py-3 font-bold text-gray-900">Durée</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-gray-100">
                  <td className="py-3 pr-4 font-mono text-xs">_va</td>
                  <td className="py-3 pr-4">Vercel Analytics</td>
                  <td className="py-3 pr-4">Mesure d&apos;audience anonymisée</td>
                  <td className="py-3">Session</td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="text-base font-semibold text-gray-800 mb-3">Cookies tiers</h3>
          <P>
            Certains services tiers intégrés à Konvert (comme Stripe pour le paiement) peuvent déposer leurs propres cookies.
            Ces cookies sont soumis aux politiques de confidentialité de leurs fournisseurs respectifs.
            Konvert n&apos;a aucun contrôle sur ces cookies tiers.
          </P>

          <H2>3. Gestion de vos préférences</H2>
          <P>
            Lors de votre première visite, un bandeau vous permet d&apos;accepter ou de refuser les cookies non essentiels.
            Vous pouvez modifier vos préférences à tout moment :
          </P>
          <ul className="text-sm text-gray-600 leading-relaxed mb-6 list-disc pl-5 space-y-1">
            <li><strong>Via le bandeau cookies :</strong> accessible en bas de chaque page du site</li>
            <li><strong>Via votre navigateur :</strong> chaque navigateur propose des paramètres de gestion des cookies dans ses options de confidentialité</li>
          </ul>
          <P>
            La désactivation de certains cookies peut affecter votre expérience de navigation et limiter l&apos;accès
            à certaines fonctionnalités du Service.
          </P>

          <H2>4. Durée de conservation</H2>
          <P>
            Conformément aux recommandations de la CNIL, les cookies de mesure d&apos;audience sont conservés pour une
            durée maximale de <strong>13 mois</strong>. Les cookies de session sont supprimés à la fermeture de votre navigateur.
            Le cookie de consentement est conservé pendant <strong>12 mois</strong>.
          </P>

          <H2>5. Base légale</H2>
          <P>
            Les cookies strictement nécessaires sont déposés sur la base de notre intérêt légitime à assurer le
            fonctionnement du Service. Les cookies d&apos;analyse sont déposés uniquement après obtention de votre
            consentement, conformément à l&apos;article 82 de la loi Informatique et Libertés et aux directives de la CNIL.
          </P>

          <H2>6. Contact</H2>
          <P last>
            Pour toute question concernant notre utilisation des cookies, contactez-nous à{' '}
            <A href="mailto:contact@konvertpilot.com">contact@konvertpilot.com</A>.
          </P>

          <Nav current="cookies" />
        </div>
      </section>
    </>
  )
}

function H2({ children, first }: { children: React.ReactNode; first?: boolean }) {
  return <h2 className={`text-xl font-bold text-gray-900 mb-4 ${first ? 'mt-0' : 'mt-8'}`}>{children}</h2>
}
function P({ children, last }: { children: React.ReactNode; last?: boolean }) {
  return <p className={`text-sm text-gray-600 leading-relaxed ${last ? 'mb-0' : 'mb-4'}`}>{children}</p>
}
function A({ href, children }: { href: string; children: React.ReactNode }) {
  return <a href={href} className="text-[#5B47F5] font-semibold hover:underline">{children}</a>
}
function Nav({ current }: { current: string }) {
  const links = [
    { href: '/legal/cgu', label: 'CGU' },
    { href: '/legal/cgv', label: 'CGV' },
    { href: '/legal/privacy', label: 'Confidentialité' },
    { href: '/legal/cookies', label: 'Cookies' },
    { href: '/legal/mentions', label: 'Mentions légales' },
  ]
  return (
    <div className="mt-10 pt-8 border-t border-gray-100 flex flex-wrap gap-4 text-sm">
      {links.filter(l => !l.href.endsWith(current)).map(l => (
        <Link key={l.href} href={l.href} className="text-[#5B47F5] font-semibold hover:underline">{l.label}</Link>
      ))}
    </div>
  )
}
