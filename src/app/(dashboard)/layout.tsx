import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { getStoreBuilderSession } from '@/lib/store-builder/access'
import { createClient } from '@/lib/supabase/server'
import { getUserInitial } from '@/lib/user-initial'

// Layout SERVEUR du dashboard : calcule la visibilité de l'onglet Store
// Builder (flag + admin + plan, cf. src/lib/store-builder/flag.ts) puis
// délègue l'UI au shell client. Starter voit l'onglet (écran d'upgrade) ;
// seul le cas "hidden" (flag OFF hors admin) le retire.
// L'initiale de l'avatar est aussi calculée ici (nom du profil, sinon email)
// pour être juste dès le premier rendu, sans clignotement côté client.
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  let showStoreBuilder = false
  let session: Awaited<ReturnType<typeof getStoreBuilderSession>> | null = null
  try {
    session = await getStoreBuilderSession()
    showStoreBuilder = session.access.kind !== 'hidden'
  } catch (err) {
    // Une panne Supabase ne doit jamais casser tout le dashboard pour un
    // onglet : on le masque simplement.
    console.error('[dashboard/layout] store builder access check failed:', err)
  }

  let userInitial = '?'
  try {
    const supabase = session?.supabase ?? await createClient()
    const user = session?.authChecked ? session.user : (await supabase.auth.getUser()).data.user
    if (user) {
      const { data: profile } = await supabase
        .from('users')
        .select('name')
        .eq('id', user.id)
        .maybeSingle<{ name: string | null }>()
      userInitial = getUserInitial(profile?.name, user.email)
    }
  } catch (err) {
    console.error('[dashboard/layout] user initial lookup failed:', err)
  }

  return (
    <DashboardShell showStoreBuilder={showStoreBuilder} userInitial={userInitial}>
      {children}
    </DashboardShell>
  )
}
