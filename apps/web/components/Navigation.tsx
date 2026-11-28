'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import {
  Home, Wallet, Plus, List, Menu, X, CreditCard,
  Users, PiggyBank, Landmark, TrendingUp, Settings,
  BarChart3, Tags, HelpCircle, Pin, PinOff, ArrowLeftRight
} from 'lucide-react'
import { LogoutButton } from './LogoutButton'
import { SyncStatusBadge } from './SyncStatusBadge'
import { BrandIcon } from './BrandIcon'
import { getEnvironmentInfo, type EnvironmentSwitchTarget } from '@/lib/version'
import { useOptionalLedger } from '@/lib/ledger/ledger-context'
import { normalizeUserType, type UserType } from '@/lib/types'

const BASE_MAIN_ITEMS = [
  { href: '/dashboard', label: 'Inicio', icon: Home },
  { href: '/accounts', label: 'Cuentas', icon: Wallet },
  { href: '/transactions', label: 'Movimientos', icon: List }
]

const MORE_ITEMS = [
  { href: '/analytics', label: 'Análisis', icon: BarChart3, ready: true },
  { href: '/categories', label: 'Categorías', icon: Tags, ready: true },
  { href: '/people', label: 'Personas', icon: Users, ready: true },
  { href: '/budget', label: 'Presupuesto', icon: PiggyBank, ready: true },
  { href: '/loans', label: 'Préstamos', icon: Landmark, ready: true },
  { href: '/portfolio', label: 'Portafolio', icon: TrendingUp, ready: true },
  { href: '/help', label: 'Ayuda & Wiki', icon: HelpCircle, ready: true },
  { href: '/settings', label: 'Ajustes', icon: Settings, ready: true }
]

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  collapsed = false
}: {
  href: string
  label: string
  icon: any
  active: boolean
  collapsed?: boolean
}) {
  return (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      aria-label={label}
      className={`flex items-center gap-3 h-10 px-[13px] rounded-control text-sm overflow-hidden whitespace-nowrap transition-colors ${
        active
          ? 'bg-accent/15 text-accent font-medium'
          : 'text-text-secondary hover:text-text-primary hover:bg-surface-2/70'
      }`}
    >
      <Icon size={18} className="shrink-0" />
      <span
        className={`transition-opacity duration-150 ${
          collapsed ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        {label}
      </span>
    </Link>
  )
}

export interface NavigationProps {
  isPinned?: boolean
  onTogglePin?: () => void
  initialUserType?: UserType
  envSwitchTarget?: EnvironmentSwitchTarget | null
}

export function Navigation({
  isPinned = false,
  onTogglePin,
  initialUserType = 'STANDARD',
  envSwitchTarget = null
}: NavigationProps = {}) {
  const pathname = usePathname() ?? ''
  const [moreOpen, setMoreOpen] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const envInfo = getEnvironmentInfo()
  const ledger = useOptionalLedger()

  const effectiveUserType = normalizeUserType(ledger?.settings?.user_type ?? initialUserType)
  const isAdmin = effectiveUserType === 'ADMIN'
  const isExpanded = isPinned || isHovered

  const hasCreditCards = (ledger?.accounts ?? []).some((a) => a.type === 'credit_card')

  const mainItems = hasCreditCards
    ? [
      BASE_MAIN_ITEMS[0],
      BASE_MAIN_ITEMS[1],
      { href: '/cards', label: 'Tarjetas de crédito', icon: CreditCard },
      BASE_MAIN_ITEMS[2]
    ]
    : BASE_MAIN_ITEMS

  const isActive = (href: string) => {
    if (pathname === href) return true
    if (!pathname.startsWith(href + '/')) return false
    // El formulario vive en /transactions/new; no marcar Movimientos como activo.
    if (href === '/transactions' && pathname.startsWith('/transactions/new')) return false
    return true
  }

  return (
    <div>
      {/* ── Top bar mobile (< md) ── */}
      <header className="md:hidden sticky top-0 inset-x-0 h-12 bg-surface-1/90 backdrop-blur border-b border-border flex items-center justify-between px-4 z-30">
        <div className="flex items-center gap-2 font-display text-base font-medium">
          <BrandIcon size={22} />
          <span>Finance Nomad</span>
        </div>
        <SyncStatusBadge />
      </header>

      {/* ── Sidebar web (>= md) ── */}
      <aside
        aria-label="Navegación principal"
        data-expanded={isExpanded ? 'true' : 'false'}
        data-pinned={isPinned ? 'true' : 'false'}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={`hidden md:flex md:flex-col md:fixed md:inset-y-0 md:left-0 md:z-40 md:border-r md:border-border md:bg-surface-1 md:py-4 md:px-2.5 transition-[width] duration-200 ease-out overflow-hidden ${
          isExpanded ? 'md:w-56' : 'md:w-16'
        }`}
      >
        <div className="flex items-center justify-between h-10 mb-5">
          {isExpanded ? (
            <>
              <div className="flex items-center gap-2 font-display text-base font-medium whitespace-nowrap truncate pl-1.5">
                <BrandIcon size={22} />
                <span className="truncate">Finance Nomad</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <SyncStatusBadge />
                {onTogglePin && (
                  <button
                    type="button"
                    onClick={onTogglePin}
                    aria-label={isPinned ? 'Desfijar barra lateral' : 'Fijar barra lateral'}
                    aria-pressed={isPinned}
                    title={isPinned ? 'Desfijar barra lateral' : 'Fijar barra lateral'}
                    className={`flex items-center justify-center w-7 h-7 rounded-control transition-colors ${
                      isPinned
                        ? 'bg-accent/15 text-accent hover:bg-accent/25'
                        : 'text-text-muted hover:text-text-primary hover:bg-surface-2'
                    }`}
                  >
                    {isPinned ? <PinOff size={15} /> : <Pin size={15} />}
                  </button>
                )}
              </div>
            </>
          ) : (
            <div
              title="Finance Nomad"
              className="mx-auto flex items-center justify-center shrink-0"
            >
              <BrandIcon variant="badge" size={36} title="Finance Nomad" />
            </div>
          )}
        </div>

        <Link
          href="/transactions/new"
          aria-label="Cargar movimiento"
          title={!isExpanded ? 'Cargar movimiento' : undefined}
          className="flex items-center gap-2.5 h-10 w-full mb-4 px-[13px] bg-accent text-[color:var(--on-accent)] rounded-control text-sm font-medium overflow-hidden whitespace-nowrap"
        >
          <Plus size={18} className="shrink-0" />
          <span
            className={`transition-opacity duration-150 ${
              isExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            Cargar movimiento
          </span>
        </Link>

        <nav className="flex-1 space-y-1 overflow-y-auto overflow-x-hidden">
          {mainItems.map((item) => (
            <NavLink
              key={item.href}
              {...item}
              active={isActive(item.href)}
              collapsed={!isExpanded}
            />
          ))}
          <div className="h-px bg-border my-3" />
          {MORE_ITEMS.map((item) =>
            item.ready ? (
              <NavLink
                key={item.href}
                {...item}
                active={isActive(item.href)}
                collapsed={!isExpanded}
              />
            ) : (
              <div
                key={item.href}
                title={!isExpanded ? item.label : undefined}
                className="flex items-center gap-3 h-10 px-[13px] text-sm text-text-muted overflow-hidden whitespace-nowrap"
              >
                <item.icon size={18} className="shrink-0" />
                <span
                  className={`transition-opacity duration-150 ${
                    isExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  {item.label}
                  <span className="text-xs"> · pronto</span>
                </span>
              </div>
            )
          )}
        </nav>

        <div className="border-t border-border pt-3 space-y-2">
          {isAdmin && (
            <div
              title={!isExpanded ? `v${envInfo.version} · ${envInfo.label}` : undefined}
              className={`flex items-center h-6 text-[11px] text-text-muted overflow-hidden whitespace-nowrap ${
                isExpanded ? 'justify-between px-2 gap-1.5' : 'justify-center'
              }`}
            >
              {isExpanded ? (
                <>
                  <span className="font-mono tabular-nums shrink-0">v{envInfo.version}</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        envInfo.isProduction ? 'text-income' : 'text-accent'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          envInfo.isProduction ? 'bg-income' : 'bg-accent'
                        }`}
                      />
                      {envInfo.label}
                    </span>
                    {envSwitchTarget && (
                      <a
                        href={envSwitchTarget.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={envSwitchTarget.label}
                        aria-label={envSwitchTarget.label}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control border border-border bg-surface-2 text-text-secondary hover:text-text-primary hover:border-accent/50 transition-colors text-[10px] font-medium shrink-0"
                      >
                        <ArrowLeftRight size={10} />
                        {envSwitchTarget.shortLabel}
                      </a>
                    )}
                  </div>
                </>
              ) : (
                <span
                  className={`w-2 h-2 rounded-full ${
                    envInfo.isProduction ? 'bg-income' : 'bg-accent'
                  }`}
                />
              )}
            </div>
          )}
          <LogoutButton collapsed={!isExpanded} />
        </div>
      </aside>

      {/* ── Tab bar mobile (< md) ── */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-surface-1 border-t border-border flex items-center justify-around py-2 z-40">
        {BASE_MAIN_ITEMS.slice(0, 2).map((item) => (
          <Link key={item.href} href={item.href} className="flex flex-col items-center gap-1 px-2">
            <item.icon size={20} className={isActive(item.href) ? 'text-accent' : 'text-text-secondary'} />
            <span className={`text-[11px] ${isActive(item.href) ? 'text-accent' : 'text-text-secondary'}`}>
              {item.label}
            </span>
          </Link>
        ))}

        <Link
          href="/transactions/new"
          aria-label="Nuevo movimiento"
          className="flex items-center justify-center w-12 h-12 -mt-6 rounded-full bg-accent text-[color:var(--on-accent)] border-2 border-surface-0"
        >
          <Plus size={22} />
        </Link>

        {hasCreditCards ? (
          <Link href="/cards" className="flex flex-col items-center gap-1 px-2">
            <CreditCard size={20} className={isActive('/cards') ? 'text-accent' : 'text-text-secondary'} />
            <span className={`text-[10px] text-center leading-tight ${isActive('/cards') ? 'text-accent' : 'text-text-secondary'}`}>
              Tarjetas de crédito
            </span>
          </Link>
        ) : (
          <Link href="/transactions" className="flex flex-col items-center gap-1 px-2">
            <List size={20} className={isActive('/transactions') ? 'text-accent' : 'text-text-secondary'} />
            <span className={`text-[11px] ${isActive('/transactions') ? 'text-accent' : 'text-text-secondary'}`}>
              Movimientos
            </span>
          </Link>
        )}

        <button onClick={() => setMoreOpen(true)} className="flex flex-col items-center gap-1 px-2">
          <Menu size={20} className="text-text-secondary" />
          <span className="text-[11px] text-text-secondary">Más</span>
        </button>
      </nav>

      {/* ── Sheet "Más" mobile ── */}
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex items-end" role="dialog" aria-label="Más opciones">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMoreOpen(false)} />
          <div className="relative w-full bg-surface-2 rounded-t-card p-4 space-y-1">
            <div className="flex justify-between items-center mb-2">
              <p className="font-display text-base font-medium">Más</p>
              <button onClick={() => setMoreOpen(false)} aria-label="Cerrar">
                <X size={20} className="text-text-secondary" />
              </button>
            </div>
            {hasCreditCards && (
              <Link
                href="/transactions"
                onClick={() => setMoreOpen(false)}
                className={`flex items-center gap-3 px-2 py-3 text-sm rounded-control ${isActive('/transactions') ? 'text-accent font-medium' : 'text-text-primary'
                  }`}
              >
                <List size={18} />
                Movimientos
              </Link>
            )}
            {MORE_ITEMS.map((item) =>
              item.ready ? (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  className={`flex items-center gap-3 px-2 py-3 text-sm rounded-control ${isActive(item.href) ? 'text-accent font-medium' : 'text-text-primary'
                    }`}
                >
                  <item.icon size={18} />
                  {item.label}
                </Link>
              ) : (
                <div key={item.href} className="flex items-center gap-3 px-2 py-3 text-sm text-text-muted">
                  <item.icon size={18} />
                  {item.label}
                  <span className="text-xs">· pronto</span>
                </div>
              )
            )}
            <div className="border-t border-border pt-3 mt-2 space-y-2">
              {isAdmin && (
                <div className="flex items-center justify-between px-2 text-[11px] text-text-muted gap-2">
                  <span className="font-mono tabular-nums">v{envInfo.version}</span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        envInfo.isProduction ? 'text-income' : 'text-accent'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          envInfo.isProduction ? 'bg-income' : 'bg-accent'
                        }`}
                      />
                      {envInfo.label}
                    </span>
                    {envSwitchTarget && (
                      <a
                        href={envSwitchTarget.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={envSwitchTarget.label}
                        aria-label={envSwitchTarget.label}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control border border-border bg-surface-1 text-text-secondary hover:text-text-primary transition-colors text-[11px] font-medium"
                      >
                        <ArrowLeftRight size={11} />
                        {envSwitchTarget.shortLabel}
                      </a>
                    )}
                  </div>
                </div>
              )}
              <LogoutButton />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
