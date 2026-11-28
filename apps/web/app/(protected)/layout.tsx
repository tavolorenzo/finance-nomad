import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAuthenticatedUser } from '@/lib/supabase/auth-helper'
import { ProtectedShell } from '@/components/ProtectedShell'
import { LedgerProvider } from '@/lib/ledger/ledger-context'
import { SIDEBAR_PINNED_COOKIE_NAME, parseSidebarPinned } from '@/lib/sidebar'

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

  const cookiePinned = cookies().get(SIDEBAR_PINNED_COOKIE_NAME)?.value
  const initialPinned = parseSidebarPinned(cookiePinned) ?? false

  return (
    <LedgerProvider>
      <div>
        <ProtectedShell initialPinned={initialPinned}>
          {children}
        </ProtectedShell>
        {/* Wrapper estable: @modal a veces es null y Next inyecta un placeholder
            distinto en servidor vs cliente si el slot queda suelto. */}
        <div>{modal}</div>
      </div>
    </LedgerProvider>
  )
}
