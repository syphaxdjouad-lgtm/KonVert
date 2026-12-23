import type { Metadata } from 'next'
import Link from 'next/link'

// GDPR art. 14 notice (data collected indirectly) linked from the signature of
// every prospecting message sent by LUNA CORPORATION LTD (AUDITSHOP, KONVERT).
// Content follows projets/piste/docs/legal/2026-12-09-prospection-b2b.md §3.
// Informational only: no CTA, no pricing, no signup link on this page.

export const metadata: Metadata = {
  title: 'Pourquoi avez-vous reçu ce message ?',
  description:
    "Vous avez reçu un message de LUNA CORPORATION LTD : d'où viennent vos coordonnées, ce que nous en faisons, combien de temps nous les gardons et comment ne plus rien recevoir.",
  alternates: { canonical: '/pourquoi-ce-message' },
}

const CONTACT_EMAIL = 'contact@konvertpilot.com'

export default function PourquoiCeMessagePage() {
  return (
    <>
      <section className="pt-32 pb-14" style={{ background: 'linear-gradient(135deg, #08080f 0%, #0f0f2e 100%)' }}>
        <div className="max-w-3xl mx-auto px-5 sm:px-8 text-center">
          <h1 className="text-3xl sm:text-4xl font-black text-white mb-4">Pourquoi avez-vous reçu ce message ?</h1>
          <p className="text-sm" style={{ color: '#8b8baa' }}>Dernière mise à jour : 9 décembre 2026</p>
        </div>
      </section>

      <section className="py-16 bg-white">
        <div className="max-w-3xl mx-auto px-5 sm:px-8">
          <P>
            Vous avez reçu un message de LUNA CORPORATION LTD, par email, sur Instagram ou sur LinkedIn.
            Cette page explique d&apos;où viennent vos coordonnées, ce que nous en faisons, combien de temps
            nous les gardons et comment ne plus rien recevoir.
          </P>

          <div className="rounded-xl border border-gray-200 bg-gray-50 p-5 mb-8">
            <p className="text-sm text-gray-700 leading-relaxed">
              <strong>Pour ne plus recevoir de message :</strong> répondez simplement « STOP » au message reçu,
              ou écrivez-nous à <A href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</A>. Vous n&apos;avez pas à
              vous justifier et c&apos;est gratuit. Votre demande vaut pour tous nos canaux : email, Instagram
              et LinkedIn.
            </p>
          </div>

          <H2>1. Qui vous a écrit</H2>
          <P>
            Le message vient de <strong>LUNA CORPORATION LTD</strong>, société de droit anglais immatriculée
            sous le numéro 16526908, dont le siège est situé 71-75 Shelton Street, Covent Garden, London WC2H 9JQ,
            Royaume-Uni. C&apos;est elle qui décide de l&apos;usage de vos données (on dit « responsable du
            traitement »). Pour toute question : <A href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</A>.
          </P>
          <P>
            Nous proposons deux services aux boutiques en ligne : AUDITSHOP, une revue de boutique en ligne,
            et KONVERT, un outil de création de pages produit.
          </P>

          <H2>2. Pourquoi nous vous avons contacté</H2>
          <P>
            Nous écrivons à des boutiques en ligne françaises dont les coordonnées de contact sont publiées
            pour être contactées. Notre message concerne votre activité de vente en ligne : c&apos;est de la
            prospection commerciale entre professionnels.
          </P>

          <H2>3. D&apos;où viennent vos coordonnées</H2>
          <P>
            Nous les avons relevées sur le site public de votre boutique (par exemple la page contact ou les
            mentions légales), ou sur son compte public Instagram ou LinkedIn. Si vous voulez savoir sur quelle
            page précise nous les avons trouvées, demandez-le-nous : nous vous l&apos;indiquerons.
          </P>

          <H2>4. Les données que nous avons</H2>
          <Ul
            items={[
              "le nom de la boutique et l'adresse de son site ;",
              "l'adresse email de contact ou le nom du compte Instagram ou LinkedIn ;",
              "s'ils sont publiés, le prénom, le nom et la fonction de la personne qui dirige la boutique ;",
              "l'historique de nos échanges : date, canal utilisé et votre éventuelle réponse.",
            ]}
          />
          <P>Nous n&apos;avons aucune donnée sensible (santé, opinions, etc.) et nous n&apos;en cherchons pas.</P>

          <H2>5. Ce que nous en faisons et sur quelle base</H2>
          <P>
            Vos données servent uniquement à vous présenter nos services et à suivre nos échanges avec vous.
            La base légale est notre <strong>intérêt légitime</strong> (article 6.1.f du RGPD) : faire connaître
            nos services à des professionnels dont l&apos;activité est concernée.
          </P>
          <P>
            Nous tenons compte de vos intérêts : le message porte sur votre métier, vous pouvez y mettre fin
            d&apos;un seul mot, et vos données ne sont ni vendues, ni louées, ni cédées.
          </P>

          <H2>6. Qui y a accès</H2>
          <P>
            L&apos;équipe de LUNA CORPORATION LTD. Vos données passent aussi par les prestataires techniques
            qui travaillent pour notre compte : le service d&apos;envoi d&apos;emails et l&apos;hébergeur de
            notre fichier de prospection. Ils n&apos;ont pas le droit de les utiliser pour eux-mêmes. Les messages
            envoyés sur Instagram ou LinkedIn passent par ces plateformes, selon leurs propres règles.
          </P>
          <P>
            LUNA CORPORATION LTD est établie au Royaume-Uni, pays dont la Commission européenne reconnaît le
            niveau de protection des données (décision d&apos;adéquation). Si un prestataire traite vos données
            dans un autre pays hors de l&apos;Union européenne, ce transfert est encadré par les clauses
            contractuelles types de la Commission européenne ou par un mécanisme reconnu équivalent.
          </P>

          <H2>7. Combien de temps nous les gardons</H2>
          <P>
            <strong>12 mois après le dernier échange sans réponse, 3 ans maximum.</strong> Si vous ne nous
            répondez pas, nous supprimons vos données 12 mois après notre dernier message. Dans tous les cas,
            nous ne les gardons pas plus de 3 ans.
          </P>
          <P>
            Si vous nous demandez de ne plus vous écrire, nous gardons seulement votre adresse email ou le nom
            de votre compte dans une liste d&apos;opposition, pendant 3 ans, pour être sûrs de ne plus vous
            contacter. Cette liste ne sert à rien d&apos;autre.
          </P>

          <H2>8. Vos droits</H2>
          <P>Vous pouvez à tout moment, gratuitement :</P>
          <Ul
            items={[
              "demander quelles données nous avons sur vous (droit d'accès) ;",
              'les faire corriger (droit de rectification) ;',
              "les faire supprimer (droit à l'effacement) ;",
              'demander que nous cessions de les utiliser pour un temps (droit à la limitation) ;',
              "refuser de recevoir nos messages, sans avoir à vous justifier (droit d'opposition).",
            ]}
          />
          <P>
            <strong>Comment faire :</strong> répondez « STOP » au message reçu pour ne plus rien recevoir, ou
            écrivez-nous à <A href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</A> pour toute autre demande.
          </P>
          <P>
            <strong>Délai :</strong> nous répondons à votre demande dans un délai d&apos;un mois au plus. Si vous
            vous opposez à nos messages, nous retirons votre adresse de nos envois avant tout nouveau message.
          </P>
          <P>
            Si vous estimez que vos droits ne sont pas respectés, vous pouvez déposer une réclamation auprès de
            la CNIL (<A href="https://www.cnil.fr">cnil.fr</A>), ou auprès de l&apos;ICO, l&apos;autorité
            britannique (<A href="https://ico.org.uk">ico.org.uk</A>).
          </P>

          <H2>9. Instagram et LinkedIn</H2>
          <P>
            Les mêmes règles s&apos;appliquent aux messages envoyés sur Instagram et sur LinkedIn : même usage des
            données, même durée de conservation, mêmes droits. Répondre « STOP » dans la conversation suffit.
          </P>

          <H2>10. Décision automatisée</H2>
          <P last>
            Aucune décision automatisée produisant des effets à votre égard n&apos;est prise à partir de vos
            données.
          </P>

          <div className="mt-10 pt-8 border-t border-gray-100 flex flex-wrap gap-4 text-sm">
            <Link href="/legal/privacy" className="text-[#5B47F5] font-semibold hover:underline">Confidentialité</Link>
            <Link href="/legal/mentions" className="text-[#5B47F5] font-semibold hover:underline">Mentions légales</Link>
          </div>
        </div>
      </section>
    </>
  )
}

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="text-xl font-bold text-gray-900 mb-4 mt-8 first:mt-0">{children}</h2>
}
function P({ children, last }: { children: React.ReactNode; last?: boolean }) {
  return <p className={`text-sm text-gray-600 leading-relaxed ${last ? 'mb-0' : 'mb-4'}`}>{children}</p>
}
function A({ href, children }: { href: string; children: React.ReactNode }) {
  return <a href={href} className="text-[#5B47F5] font-semibold hover:underline">{children}</a>
}
function Ul({ items }: { items: string[] }) {
  return (
    <ul className="text-gray-600 text-sm leading-relaxed mb-4 list-disc pl-5 space-y-1">
      {items.map((item) => <li key={item}>{item}</li>)}
    </ul>
  )
}
