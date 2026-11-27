import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { CreditCardForm } from './CreditCardForm'
import * as accountActions from '@/app/(protected)/accounts/actions'
import * as institutionActions from '@/app/(protected)/institutions/actions'
import * as modalModule from '@/components/Modal'
import * as navigationModule from 'next/navigation'
import type { Institution } from '@/lib/types'

vi.mock('@/app/(protected)/accounts/actions', () => ({
  createAccount: vi.fn()
}))

vi.mock('@/app/(protected)/institutions/actions', () => ({
  createInstitution: vi.fn()
}))

vi.mock('next/navigation', () => ({
  useRouter: vi.fn()
}))

vi.mock('@/components/Modal', () => ({
  useModal: vi.fn()
}))

describe('CreditCardForm', () => {
  const mockPush = vi.fn()
  const mockRefresh = vi.fn()
  const mockClose = vi.fn()

  const mockInstitutions: Institution[] = [
    { id: 'inst-1', name: 'Itaú', is_active: true },
    { id: 'inst-2', name: 'Santander', is_active: true }
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(navigationModule.useRouter).mockReturnValue({
      push: mockPush,
      refresh: mockRefresh,
      back: vi.fn(),
      forward: vi.fn(),
      replace: vi.fn(),
      prefetch: vi.fn()
    } as any)

    vi.mocked(modalModule.useModal).mockReturnValue({
      isModal: false,
      close: mockClose
    })

    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
      writable: true
    })
  })

  it('permite crear una tarjeta de crédito eligiendo una institución vigente y redirige a /cards', async () => {
    vi.mocked(accountActions.createAccount).mockResolvedValueOnce({ id: 'card-1' })

    render(<CreditCardForm institutions={mockInstitutions} />)

    fireEvent.change(screen.getByLabelText(/institución emisora/i), {
      target: { value: 'inst-2' }
    })
    fireEvent.change(screen.getByLabelText(/nombre de la tarjeta/i), {
      target: { value: 'Visa Platinum' }
    })
    fireEvent.change(screen.getByLabelText(/moneda nativa/i), {
      target: { value: 'USD' }
    })
    fireEvent.change(screen.getByLabelText(/límite de crédito/i), {
      target: { value: '5000' }
    })
    fireEvent.change(screen.getByLabelText(/día de cierre/i), {
      target: { value: '22' }
    })

    fireEvent.click(screen.getByRole('button', { name: /^crear tarjeta de crédito$/i }))

    await waitFor(() => {
      expect(institutionActions.createInstitution).not.toHaveBeenCalled()
      expect(accountActions.createAccount).toHaveBeenCalledWith({
        institutionId: 'inst-2',
        name: 'Visa Platinum',
        type: 'credit_card',
        currencyNative: 'USD',
        creditLimit: 5000,
        closingDay: 22
      })
      expect(mockPush).toHaveBeenCalledWith('/cards')
      expect(mockRefresh).toHaveBeenCalled()
    })
  })

  it('permite alternar a crear una nueva institución emisora en el mismo paso', async () => {
    vi.mocked(institutionActions.createInstitution).mockResolvedValueOnce({ id: 'inst-new' })
    vi.mocked(accountActions.createAccount).mockResolvedValueOnce({ id: 'card-new' })

    render(<CreditCardForm institutions={mockInstitutions} />)

    fireEvent.click(screen.getByRole('button', { name: /nueva institución/i }))

    fireEvent.change(screen.getByLabelText(/nueva institución emisora/i), {
      target: { value: 'Scotiabank' }
    })
    fireEvent.change(screen.getByLabelText(/nombre de la tarjeta/i), {
      target: { value: 'Mastercard Black' }
    })

    fireEvent.click(screen.getByRole('button', { name: /^crear tarjeta de crédito$/i }))

    await waitFor(() => {
      expect(institutionActions.createInstitution).toHaveBeenCalledWith('Scotiabank', {
        createCashAccount: false
      })
      expect(accountActions.createAccount).toHaveBeenCalledWith({
        institutionId: 'inst-new',
        name: 'Mastercard Black',
        type: 'credit_card',
        currencyNative: 'EUR',
        creditLimit: null
      })
      expect(mockPush).toHaveBeenCalledWith('/cards')
    })
  })

  it('muestra directamente el campo de nueva institución si no hay instituciones activas', async () => {
    vi.mocked(institutionActions.createInstitution).mockResolvedValueOnce({ id: 'inst-first' })
    vi.mocked(accountActions.createAccount).mockResolvedValueOnce({ id: 'card-first' })

    render(<CreditCardForm institutions={[]} />)

    expect(screen.getByLabelText(/nueva institución emisora/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /usar existente/i })).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/nueva institución emisora/i), {
      target: { value: 'BBVA' }
    })
    fireEvent.change(screen.getByLabelText(/nombre de la tarjeta/i), {
      target: { value: 'Visa Gold' }
    })
    fireEvent.click(screen.getByRole('button', { name: /^crear tarjeta de crédito$/i }))

    await waitFor(() => {
      expect(institutionActions.createInstitution).toHaveBeenCalledWith('BBVA', {
        createCashAccount: false
      })
      expect(accountActions.createAccount).toHaveBeenCalledWith(
        expect.objectContaining({
          institutionId: 'inst-first',
          name: 'Visa Gold',
          type: 'credit_card'
        })
      )
    })
  })

  it('permite usar "Crear y agregar otra tarjeta" manteniendo la institución recién creada', async () => {
    vi.mocked(institutionActions.createInstitution).mockResolvedValueOnce({ id: 'inst-amex' })
    vi.mocked(accountActions.createAccount).mockResolvedValueOnce({ id: 'card-1' })

    render(<CreditCardForm institutions={mockInstitutions} />)

    fireEvent.click(screen.getByRole('button', { name: /nueva institución/i }))
    fireEvent.change(screen.getByLabelText(/nueva institución emisora/i), {
      target: { value: 'American Express' }
    })
    const nameInput = screen.getByLabelText(/nombre de la tarjeta/i)
    fireEvent.change(nameInput, { target: { value: 'Amex Gold' } })

    fireEvent.click(screen.getByRole('button', { name: /crear y agregar otra tarjeta/i }))

    await waitFor(() => {
      expect(screen.getByText(/se creó "Amex Gold"/i)).toBeInTheDocument()
    })

    expect(nameInput).toHaveValue('')
    expect(mockPush).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/institución emisora/i)).toHaveValue('inst-amex')
  })

  it('cierra el modal cuando está dentro de un modal interceptado', async () => {
    vi.mocked(modalModule.useModal).mockReturnValue({
      isModal: true,
      close: mockClose
    })
    vi.mocked(accountActions.createAccount).mockResolvedValueOnce({ id: 'card-modal' })

    render(<CreditCardForm institutions={mockInstitutions} />)

    fireEvent.change(screen.getByLabelText(/nombre de la tarjeta/i), {
      target: { value: 'Visa Infinite' }
    })
    fireEvent.click(screen.getByRole('button', { name: /^crear tarjeta de crédito$/i }))

    await waitFor(() => {
      expect(mockClose).toHaveBeenCalled()
      expect(mockPush).not.toHaveBeenCalled()
      expect(mockRefresh).toHaveBeenCalled()
    })
  })

  it('muestra aviso y bloquea envío cuando está offline', () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
      writable: true
    })

    render(<CreditCardForm institutions={mockInstitutions} />)

    expect(screen.getByText(/estás sin conexión/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sin conexión a internet/i })).toBeDisabled()
  })
})
