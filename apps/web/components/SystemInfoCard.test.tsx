import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { SystemInfoCard } from './SystemInfoCard'
import * as versionModule from '@/lib/version'
import * as outboxModule from '@/lib/storage/outbox-db'

vi.mock('@/lib/version', () => ({
  getEnvironmentInfo: vi.fn(),
  isUpdateAvailable: vi.fn()
}))

vi.mock('@/lib/hooks/use-online-status', () => ({
  useOnlineStatus: vi.fn(() => true)
}))

vi.mock('@/lib/storage/outbox-db', () => ({
  clearLedgerDb: vi.fn(() => Promise.resolve())
}))

vi.mock('@/lib/ledger/ledger-context', () => ({
  useOptionalLedger: vi.fn(() => ({
    refresh: vi.fn(() => Promise.resolve())
  }))
}))

describe('SystemInfoCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renderiza información de entorno producción con switch _blank y sin botón de sync', () => {
    vi.mocked(versionModule.getEnvironmentInfo).mockReturnValue({
      version: '2.32.0',
      commitSha: null,
      env: 'production',
      label: 'Producción',
      description: 'Entorno oficial en producción.',
      isProduction: true,
      isDevelopment: false,
      isStaging: false,
      supabaseHost: 'prod.supabase.co'
    })

    render(
      <SystemInfoCard
        envSwitchTarget={{
          label: 'Ir a Desarrollo',
          shortLabel: 'Dev',
          url: 'https://finance-nomad-dev.vercel.app',
          targetEnv: 'development'
        }}
      />
    )
    expect(screen.getByText('Sistema y entorno')).toBeInTheDocument()
    expect(screen.getByText('Producción')).toBeInTheDocument()
    expect(screen.getByText('Operando en producción')).toBeInTheDocument()
    expect(screen.getByText('v2.32.0')).toBeInTheDocument()
    expect(screen.getByText('prod.supabase.co')).toBeInTheDocument()

    const switchLink = screen.getByRole('link', { name: /Ir a Desarrollo/i })
    expect(switchLink).toHaveAttribute('href', 'https://finance-nomad-dev.vercel.app')
    expect(switchLink).toHaveAttribute('target', '_blank')
    expect(switchLink).toHaveAttribute('rel', 'noopener noreferrer')

    // En producción el bloque de sync Prod -> Dev jamás debe renderizarse
    expect(screen.queryByText('Sincronizar datos desde Producción')).not.toBeInTheDocument()
  })

  it('renderiza información de entorno desarrollo y permite ejecutar sync Prod -> Dev con confirmación', async () => {
    vi.mocked(versionModule.getEnvironmentInfo).mockReturnValue({
      version: '2.32.0',
      commitSha: null,
      env: 'development',
      label: 'Desarrollo',
      description: 'Entorno local de prueba.',
      isProduction: false,
      isDevelopment: true,
      isStaging: false,
      supabaseHost: 'dev.supabase.co'
    })

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        counts: {
          institutions: 3,
          accounts: 5,
          categories: 12,
          people: 2,
          master_transactions: 140,
          budget_estimates: 8,
          loans: 1,
          loan_installments: 12,
          portfolio_transactions: 4,
          user_settings: 1
        }
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<SystemInfoCard />)
    expect(screen.getByText('Desarrollo')).toBeInTheDocument()
    expect(screen.getByText('Modo desarrollo activo')).toBeInTheDocument()
    expect(screen.getByText('Sincronizar datos desde Producción')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Sincronizar Prod → Dev/i }))
    expect(screen.getByText(/reemplazar tus registros actuales de desarrollo/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Confirmar sincronización/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/sync-from-prod',
        expect.objectContaining({ method: 'POST' })
      )
      expect(outboxModule.clearLedgerDb).toHaveBeenCalledTimes(1)
      expect(screen.getByText(/Sincronización completada/i)).toBeInTheDocument()
    })

    vi.unstubAllGlobals()
  })
})
