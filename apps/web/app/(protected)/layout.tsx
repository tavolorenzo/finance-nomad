import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAuthenticatedUser } from '@/lib/supabase/auth-helper'
import { ProtectedShell } from '@/components/ProtectedShell'
import { LedgerProvider } from '@/lib/ledger/ledger-context'
import { SIDEBAR_PINNED_COOKIE_NAME, parseSidebarPinned } from '@/lib/sidebar'
import { normalizeUserType, type UserType } from '@/lib/types'
import { getEnvironmentSwitchTarget } from '@/lib/version'

export default async function ProtectedLayout({
  children,
  modal
}: {
  children: React.ReactNode
  modal: React.ReactNode
}) {
  const supabase = await createClient()
  const user = await getAuthenticatedUser(supabase)

  // El middleware ya redirige, esto es defensa en profundidad por si el
  // layout se renderiza en un contexto donde el middleware no corrió.
  if (!user) redirect('/login')

  let userType: UserType = 'STANDARD'
  try {
    const { data } = await supabase
      .from('user_settings')
      .select('user_type')
      .eq('user_id', user.id)
      .maybeSingle<{ user_type?: string | null }>()
    userType = normalizeUserType(data?.user_type)
  } catch {
    // Modo offline o migración 0018 aún no aplicada: fallback seguro a STANDARD
  }

  const envSwitchTarget = userType === 'ADMIN' ? getEnvironmentSwitchTarget() : null

  const cookiePinned = cookies().get(SIDEBAR_PINNED_COOKIE_NAME)?.value
  const initialPinned = parseSidebarPinned(cookiePinned) ?? false

  return (
    <LedgerProvider>
      <div>
        <ProtectedShell
          initialPinned={initialPinned}
          initialUserType={userType}
          envSwitchTarget={envSwitchTarget}
        >
          {children}
        </ProtectedShell>
        {/* Wrapper estable: @modal a veces es null y Next inyecta un placeholder
            distinto en servidor vs cliente si el slot queda suelto. */}
        <div>{modal}</div>
      </div>
    </LedgerProvider>
  )
}
