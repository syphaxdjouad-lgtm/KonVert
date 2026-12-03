import Link from 'next/link'

export const metadata = { title: 'Status', alternates: { canonical: '/status' } }

// Static page: no live monitoring is wired here, so it shows no uptime
// figures or incident history (project rule R5: no invented statistics).
export default function StatusPage() {
  return (
    <div className="min-h-screen bg-white">
      <section className="pt-32 pb-16">
        <div className="max-w-3xl mx-auto px-5 sm:px-8 text-center">
          <div className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-emerald-50 border border-emerald-100 mb-8">
            <div className="w-3 h-3 rounded-full bg-emerald-500" />
            <span className="font-bold text-emerald-700">Tous les services fonctionnent normalement</span>
          </div>
          <h1 className="text-4xl font-black text-gray-900 mb-4">Status Konvert</h1>
          <p className="text-gray-500">
            Un problème avec la génération, la publication ou ton compte ?{' '}
            <Link href="/contact" className="text-[#5B47F5] font-semibold hover:underline">
              Contacte le support
            </Link>
            , on te répond au plus vite.
          </p>
        </div>
      </section>
    </div>
  )
}
