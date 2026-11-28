'use client'

import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { clearLedgerDb } from '@/lib/storage/outbox-db'
import { LogOut } from 'lucide-react'

export function LogoutButton({
  variant = 'row',
  collapsed = false
}: {
  variant?: 'row' | 'icon'
  collapsed?: boolean
}) {
  const router = useRouter()

  async function handleLogout() {
    const supabase = createClient()
    await clearLedgerDb().catch(() => {})
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  if (variant === 'icon') {
    return (
      <button onClick={handleLogout} aria-label="Cerrar sesión" className="text-text-secondary">
        <LogOut size={18} />
      </button>
    )
  }

  return (
    <button
      onClick={handleLogout}
      aria-label="Cerrar sesión"
      title={collapsed ? 'Cerrar sesión' : undefined}
      className="flex items-center gap-3 w-full h-10 px-[13px] rounded-control text-sm text-text-secondary hover:text-text-primary hover:bg-surface-2/70 transition-colors overflow-hidden whitespace-nowrap"
    >
      <LogOut size={18} className="shrink-0" />
      <span
        className={`transition-opacity duration-150 ${
          collapsed ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        Cerrar sesión
      </span>
    </button>
  )
}
