import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { RegisterCardPaymentModal } from './RegisterCardPaymentModal'
import * as ledgerContext from '@/lib/ledger/ledger-context'
import * as txActions from '@/app/(protected)/transactions/new/actions'
import type { Account } from '@/lib/types'

vi.mock('@/lib/ledger/ledger-context', () => ({
  useOptionalLedger: vi.fn()
}))

vi.mock('@/app/(protected)/transactions/new/actions', () => ({
  fetchExchangeRate: vi.fn().mockResolvedValue(40)
}))

describe('RegisterCardPaymentModal', () => {
  const mockCardAccount = {
    id: 'card-1',
    name: 'Visa Platinum',
    currency_native: 'EUR'
  }

  const mockFundingAccounts: (Account & { institutions?: { name: string } })[] = [
    {
      id: 'acc-debito',
      institution_id: 'inst-1',
      name: 'Cuenta Nómina',
      type: 'checking',
      currency_native: 'EUR',
      credit_limit: null,
      is_active: true
    }
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(ledgerContext.useOptionalLedger).mockReturnValue(null)
    vi.mocked(txActions.fetchExchangeRate).mockResolvedValue(40)
  })

  it('abre el modal de pago de tarjeta al hacer click', () => {
    render(
      <RegisterCardPaymentModal
        cardAccount={mockCardAccount}
        currentBalance={-250}
        fundingAccounts={mockFundingAccounts}
      />
    )

    const btn = screen.getByRole('button', { name: /registrar pago/i })
    fireEvent.click(btn)

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Registrar pago de tarjeta de crédito')).toBeInTheDocument()
  })

  it('permite cargar el monto total de deuda con el botón de atajo', () => {
    render(
      <RegisterCardPaymentModal
        cardAccount={mockCardAccount}
        currentBalance={-250}
        fundingAccounts={mockFundingAccounts}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /registrar pago/i }))
    const totalDebtBtn = screen.getByRole('button', { name: /pagar total/i })
    fireEvent.click(totalDebtBtn)

    const amountInput = screen.getByPlaceholderText('0.00')
    expect(amountInput).toHaveValue(250)
  })

  it('permite seleccionar el mes contable del resumen a cancelar y lo envía en la transferencia', async () => {
    const mockAddTransfer = vi.fn().mockResolvedValue({})
    vi.mocked(ledgerContext.useOptionalLedger).mockReturnValue({
      getBalance: () => -250,
      accounts: [
        { id: 'card-1', institution_id: 'inst-card' }
      ],
      addTransfer: mockAddTransfer
    } as any)

    render(
      <RegisterCardPaymentModal
        cardAccount={{ ...mockCardAccount, closing_day: 24 }}
        currentBalance={-250}
        fundingAccounts={mockFundingAccounts}
        initialPeriod="2026-10"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /registrar pago/i }))

    expect(screen.getByText(/Resumen a cancelar \(mes contable\)/i)).toBeInTheDocument()

    const amountInput = screen.getByPlaceholderText('0.00')
    fireEvent.change(amountInput, { target: { value: '250' } })

    const submitBtns = screen.getAllByRole('button', { name: /^registrar pago$/i })
    const submitBtn = submitBtns[submitBtns.length - 1]
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(mockAddTransfer).toHaveBeenCalledWith(
        expect.objectContaining({
          amountOriginal: 250,
          currencyOriginal: 'EUR',
          accountingPeriod: '2026-10',
          targetAccountingPeriod: '2026-10',
          toAccount: expect.objectContaining({
            id: 'card-1',
            type: 'credit_card'
          })
        })
      )
    })
  })

  it('permite pagar el saldo en USD de una tarjeta UYU directamente desde una cuenta USD sin conversión FX (1:1)', async () => {
    const mockAddTransfer = vi.fn().mockResolvedValue({})
    vi.mocked(ledgerContext.useOptionalLedger).mockReturnValue({
      getBalance: () => -14000,
      accounts: [{ id: 'card-uyu', institution_id: 'inst-itau' }],
      addTransfer: mockAddTransfer
    } as any)

    const fundingAccounts: (Account & { institutions?: { name: string } })[] = [
      {
        id: 'acc-uyu',
        institution_id: 'inst-itau',
        name: 'Caja UYU',
        type: 'savings',
        currency_native: 'UYU',
        credit_limit: null,
        is_active: true,
        institutions: { name: 'Itaú' }
      },
      {
        id: 'acc-usd',
        institution_id: 'inst-itau',
        name: 'Caja USD',
        type: 'savings',
        currency_native: 'USD',
        credit_limit: null,
        is_active: true,
        institutions: { name: 'Itaú' }
      }
    ]

    render(
      <RegisterCardPaymentModal
        cardAccount={{
          id: 'card-uyu',
          name: 'Tarjeta Visa',
          currency_native: 'UYU',
          closing_day: 20,
          institution_id: 'inst-itau'
        }}
        currentBalance={-14000}
        fundingAccounts={fundingAccounts}
        initialPeriod="2026-11"
        periodDueByCurrency={{ UYU: 5000, USD: 150 }}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /registrar pago/i }))

    // Cambiar moneda de pago a USD
    const usdButton = screen.getByRole('button', { name: /USD/i })
    fireEvent.click(usdButton)

    // Debe precargar 150.00 y auto-seleccionar la cuenta USD sin pedir conversión
    const amountInput = screen.getByPlaceholderText('0.00')
    expect(amountInput).toHaveValue(150)
    expect(screen.getByText(/Pago directo en USD \(sin conversión\)/i)).toBeInTheDocument()

    // Enviar el pago
    const submitBtns = screen.getAllByRole('button', { name: /^registrar pago$/i })
    fireEvent.click(submitBtns[submitBtns.length - 1])

    await waitFor(() => {
      expect(mockAddTransfer).toHaveBeenCalledWith(
        expect.objectContaining({
          fromAccount: expect.objectContaining({ id: 'acc-usd', currency_native: 'USD' }),
          toAccount: expect.objectContaining({ id: 'card-uyu', currency_native: 'UYU' }),
          amountOriginal: 150,
          currencyOriginal: 'USD',
          amountFrom: 150,
          exchangeRate: 1,
          rateOverridden: false,
          accountingPeriod: '2026-11'
        })
      )
    })
  })
})
