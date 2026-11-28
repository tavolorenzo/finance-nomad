import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { Navigation } from './Navigation'
import * as navigation from 'next/navigation'
import * as versionModule from '@/lib/version'

vi.mock('next/navigation', () => ({
  usePathname: vi.fn()
}))

vi.mock('@/lib/version', () => ({
  getEnvironmentInfo: vi.fn()
}))

vi.mock('./LogoutButton', () => ({
  LogoutButton: () => <button>Cerrar sesión mock</button>
}))

vi.mock('./SyncStatusBadge', () => ({
  SyncStatusBadge: () => <div>Sync Badge Mock</div>
}))

vi.mock('@/lib/ledger/ledger-context', () => ({
  useOptionalLedger: vi.fn(),
  useLedger: vi.fn()
}))

import * as ledgerModule from '@/lib/ledger/ledger-context'

describe('Navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(navigation.usePathname).mockReturnValue('/dashboard')
    vi.mocked(versionModule.getEnvironmentInfo).mockReturnValue({
      version: '2.31.0',
      commitSha: null,
      env: 'production',
      label: 'Producción',
      description: 'Producción',
      isProduction: true,
      isDevelopment: false,
      isStaging: false,
      supabaseHost: 'prod.supabase.co'
    })
  })

  it('renderiza elementos principales de navegación', () => {
    render(<Navigation />)
    expect(screen.getAllByText('Inicio')[0]).toBeInTheDocument()
    expect(screen.getAllByText('Cuentas')[0]).toBeInTheDocument()
    expect(screen.getAllByText('Movimientos')[0]).toBeInTheDocument()
    expect(screen.getAllByText('Cerrar sesión mock')[0]).toBeInTheDocument()
  })

  it('muestra "Tarjetas de crédito" en navegación cuando el usuario tiene plásticos activos', () => {
    vi.mocked(ledgerModule.useOptionalLedger).mockReturnValue({
      accounts: [
        { id: 'card-1', name: 'Visa Infinite', type: 'credit_card', is_active: true } as any
      ]
    } as any)

    render(<Navigation />)
    const cardNavItems = screen.getAllByText('Tarjetas de crédito')
    expect(cardNavItems.length).toBeGreaterThan(0)
  })

  it('abre y cierra el menú Más en móvil', () => {
    render(<Navigation />)
    const moreBtn = screen.getByRole('button', { name: /más/i })
    fireEvent.click(moreBtn)

    const dialog = screen.getByRole('dialog', { name: /más opciones/i })
    expect(dialog).toBeInTheDocument()

    const closeBtn = within(dialog).getByRole('button', { name: 'Cerrar' })
    fireEvent.click(closeBtn)

    expect(screen.queryByRole('dialog', { name: /más opciones/i })).not.toBeInTheDocument()
  })

  it('inicia colapsada en escritorio y se expande al hacer hover', () => {
    render(<Navigation isPinned={false} onTogglePin={vi.fn()} />)
    const aside = screen.getByLabelText('Navegación principal')

    expect(aside).toHaveAttribute('data-expanded', 'false')
    expect(aside).toHaveAttribute('data-pinned', 'false')
    expect(aside.className).toContain('md:w-16')
    expect(within(aside).getByRole('img', { name: 'Finance Nomad' })).toBeInTheDocument()

    fireEvent.mouseEnter(aside)
    expect(aside).toHaveAttribute('data-expanded', 'true')
    expect(aside.className).toContain('md:w-56')
    expect(screen.getByRole('button', { name: 'Fijar barra lateral' })).toBeInTheDocument()

    fireEvent.mouseLeave(aside)
    expect(aside).toHaveAttribute('data-expanded', 'false')
    expect(aside.className).toContain('md:w-16')
  })

  it('se mantiene expandida cuando está fijada y permite alternar el pin', () => {
    const onTogglePin = vi.fn()
    render(<Navigation isPinned={true} onTogglePin={onTogglePin} />)
    const aside = screen.getByLabelText('Navegación principal')

    expect(aside).toHaveAttribute('data-expanded', 'true')
    expect(aside).toHaveAttribute('data-pinned', 'true')
    expect(aside.className).toContain('md:w-56')

    const unpinBtn = screen.getByRole('button', { name: 'Desfijar barra lateral' })
    expect(unpinBtn).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(unpinBtn)
    expect(onTogglePin).toHaveBeenCalledTimes(1)

    fireEvent.mouseLeave(aside)
    expect(aside).toHaveAttribute('data-expanded', 'true')
  })

  it('oculta versión e indicador de entorno en la sidebar para usuarios STANDARD y PREMIUM', () => {
    render(<Navigation isPinned={true} initialUserType="STANDARD" />)
    expect(screen.queryByText('v2.31.0')).not.toBeInTheDocument()
    expect(screen.queryByText('Producción')).not.toBeInTheDocument()
  })

  it('muestra versión, indicador de entorno y switch _blank para usuarios ADMIN', () => {
    render(
      <Navigation
        isPinned={true}
        initialUserType="ADMIN"
        envSwitchTarget={{
          label: 'Ir a Desarrollo',
          shortLabel: 'Dev',
          url: 'https://finance-nomad-dev.vercel.app',
          targetEnv: 'development'
        }}
      />
    )
    expect(screen.getByText('v2.31.0')).toBeInTheDocument()
    expect(screen.getByText('Producción')).toBeInTheDocument()

    const switchLink = screen.getByRole('link', { name: 'Ir a Desarrollo' })
    expect(switchLink).toHaveAttribute('href', 'https://finance-nomad-dev.vercel.app')
    expect(switchLink).toHaveAttribute('target', '_blank')
    expect(switchLink).toHaveAttribute('rel', 'noopener noreferrer')
  })
})
