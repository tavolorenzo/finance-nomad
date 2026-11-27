import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AccountsClient } from './AccountsClient'
import * as ledgerContext from '@/lib/ledger/ledger-context'
import type { Institution, Account } from '@/lib/types'
import type { AccountBalance } from '@/lib/ledger/types'

vi.mock('@/lib/ledger/ledger-context', () => ({
  useLedger: vi.fn()
}))

describe('AccountsClient', () => {
  const mockInstitutions: (Institution & { accounts: Account[] })[] = [
    {
      id: 'inst-1',
      name: 'Santander',
      is_active: true,
      accounts: [
        {
          id: 'acc-1',
          institution_id: 'inst-1',
          name: 'Caja de Ahorro',
          type: 'savings',
          currency_native: 'EUR',
          credit_limit: null,
          is_active: true
        },
        {
          id: 'card-1',
          institution_id: 'inst-1',
          name: 'Visa Platinum',
          type: 'credit_card',
          currency_native: 'EUR',
          credit_limit: 5000,
          is_active: true
        }
      ]
    },
    {
      id: 'inst-2',
      name: 'Itaú',
      is_active: true,
      accounts: [
        {
          id: 'card-2',
          institution_id: 'inst-2',
          name: 'Itaú Visa Infinite',
          type: 'credit_card',
          currency_native: 'UYU',
          credit_limit: 120000,
          is_active: true
        }
      ]
    },
    {
      id: 'inst-3',
      name: 'Wise',
      is_active: true,
      accounts: []
    }
  ]

  const mockBalances: AccountBalance[] = [
    { accountId: 'acc-1', currency: 'EUR', balance: 1500 },
    { accountId: 'card-1', currency: 'EUR', balance: -250 }
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(ledgerContext.useLedger).mockReturnValue({
      balances: mockBalances,
      accounts: mockInstitutions.flatMap((i) => i.accounts)
    } as any)
  })

  it('renderiza instituciones ocultando cuentas de tipo credit_card y muestra botón Ir a tarjetas de crédito', () => {
    render(<AccountsClient institutions={mockInstitutions} initialBalances={mockBalances} />)

    expect(screen.getByText('Cuentas e Instituciones')).toBeInTheDocument()
    expect(screen.getByText('Santander')).toBeInTheDocument()
    expect(screen.getByText('Caja de Ahorro')).toBeInTheDocument()
    expect(screen.getByText(/1\.500|1500/)).toBeInTheDocument()

    // Las tarjetas de crédito no se listan en /accounts
    expect(screen.queryByText('Visa Platinum')).not.toBeInTheDocument()
    expect(screen.queryByText('Itaú Visa Infinite')).not.toBeInTheDocument()

    // Institución que solo tiene tarjetas de crédito muestra el mensaje específico
    expect(screen.getByText('Itaú')).toBeInTheDocument()
    expect(
      screen.getByText('Sin cuentas todavía, es posible tengas otros productos.')
    ).toBeInTheDocument()

    // Institución sin ninguna cuenta muestra el texto base
    expect(screen.getByText('Wise')).toBeInTheDocument()
    expect(screen.getByText('Sin cuentas todavía.')).toBeInTheDocument()

    // Botón de acceso rápido a /cards
    const cardsLink = screen.getByRole('link', { name: /ir a tarjetas de crédito/i })
    expect(cardsLink).toHaveAttribute('href', '/cards')
    expect(screen.queryByText(/analizar tarjetas de crédito/i)).not.toBeInTheDocument()
  })

  it('muestra siempre el botón Ir a tarjetas de crédito aunque no haya tarjetas creadas', () => {
    const onlyBankInstitutions: (Institution & { accounts: Account[] })[] = [
      {
        id: 'inst-1',
        name: 'Santander',
        is_active: true,
        accounts: [
          {
            id: 'acc-1',
            institution_id: 'inst-1',
            name: 'Caja de Ahorro',
            type: 'savings',
            currency_native: 'EUR',
            credit_limit: null,
            is_active: true
          }
        ]
      }
    ]

    render(<AccountsClient institutions={onlyBankInstitutions} initialBalances={mockBalances} />)

    const cardsLink = screen.getByRole('link', { name: /ir a tarjetas de crédito/i })
    expect(cardsLink).toHaveAttribute('href', '/cards')
  })
})
