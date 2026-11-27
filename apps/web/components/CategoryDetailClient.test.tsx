import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { CategoryDetailClient } from './CategoryDetailClient'
import type { Category, MasterTransaction } from '@/lib/types'

vi.mock('@/lib/ledger/ledger-context', () => ({
  useOptionalLedger: () => null
}))

vi.mock('@/lib/hooks/use-online-status', () => ({
  useOnlineStatus: () => true
}))

vi.mock('@/components/ConfirmTransactionButton', () => ({
  ConfirmTransactionButton: ({ transactionId }: { transactionId: string }) => (
    <button data-testid={`confirm-${transactionId}`}>Confirmar</button>
  )
}))

vi.mock('@/components/DeleteTransactionButton', () => ({
  DeleteTransactionButton: ({
    transactionId,
    onDeleted
  }: {
    transactionId: string
    onDeleted?: (id: string) => void
  }) => (
    <button
      data-testid={`delete-${transactionId}`}
      onClick={() => onDeleted?.(transactionId)}
    >
      Eliminar
    </button>
  )
}))

vi.mock('@/components/EditTransactionModal', () => ({
  EditTransactionModal: ({
    transaction,
    onClose,
    onSaved
  }: {
    transaction: MasterTransaction | null
    onClose: () => void
    onSaved?: (input: { transactionId: string; categoryId?: string | null; notes?: string }) => void
  }) =>
    transaction ? (
      <div data-testid="edit-tx-modal">
        <span>Editando {transaction.notes}</span>
        <button
          onClick={() => {
            onSaved?.({
              transactionId: transaction.id,
              categoryId: 'other-cat',
              notes: transaction.notes ?? ''
            })
            onClose()
          }}
        >
          Mover de categoría
        </button>
        <button onClick={onClose}>Cerrar</button>
      </div>
    ) : null
}))

vi.mock('@/components/CategoryModal', () => ({
  CategoryModal: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="category-modal">Modal Categoría</div> : null
}))

function makeTx(index: number, overrides: Partial<MasterTransaction> = {}): MasterTransaction {
  const day = String(((index - 1) % 28) + 1).padStart(2, '0')
  return {
    id: `tx-${index}`,
    institution_id: 'inst-1',
    account_id: 'acc-1',
    category_id: 'cat-1',
    person_id: null,
    type: 'OUTCOME',
    status: 'COMPLETED',
    date: `2026-11-${day}`,
    accounting_period: '2026-11',
    notes: `Compra ${index}`,
    amount_original: 100 * index,
    currency_original: 'UYU',
    fee_amount: 0,
    rate_overridden: false,
    amount_account: 100 * index,
    currency_account: 'UYU',
    exchange_rate: 1,
    installment_current: 1,
    installment_total: 1,
    parent_transaction_id: null,
    settled_at: null,
    settled_amount: 0,
    is_verified: false,
    ...overrides
  }
}

const mockCategory: Category = {
  id: 'cat-1',
  name: 'Supermercado',
  icon: 'shopping-cart',
  color: 'accent',
  is_active: true
}

describe('CategoryDetailClient', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    global.fetch = vi.fn()
  })

  it('muestra "Todos los movimientos" por defecto, pagina de a 20 y permite navegar de página', () => {
    const txs = Array.from({ length: 25 }, (_, i) => makeTx(i + 1))

    render(
      <CategoryDetailClient
        category={mockCategory}
        initialTransactions={txs}
        initialTotalCount={25}
        initialHasMore={false}
        todayStr="2026-11-27"
      />
    )

    expect(screen.getByText('Supermercado')).toBeInTheDocument()
    expect(screen.getByText('Todos los movimientos')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /borrar filtro/i })).not.toBeInTheDocument()

    // Paginación muestra 20 en la primera página
    expect(screen.getByRole('button', { name: 'Página 2' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Editar movimiento' })).toHaveLength(20)

    fireEvent.click(screen.getByRole('button', { name: 'Página 2' }))
    expect(screen.getAllByRole('button', { name: 'Editar movimiento' })).toHaveLength(5)
  })

  it('filtra por período contable con el stepper y permite borrar el filtro con el botón reset', async () => {
    const txNov = makeTx(1, { date: '2026-11-15', accounting_period: '2026-11', notes: 'Noviembre' })
    const txOct = makeTx(2, { date: '2026-10-10', accounting_period: '2026-10', notes: 'Octubre' })

    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ transactions: [txNov], hasMore: false })
    } as Response)

    render(
      <CategoryDetailClient
        category={mockCategory}
        initialTransactions={[txNov, txOct]}
        initialTotalCount={2}
        initialHasMore={false}
        todayStr="2026-11-27"
      />
    )

    expect(screen.getByText('Noviembre')).toBeInTheDocument()
    expect(screen.getByText('Octubre')).toBeInTheDocument()

    // Activar filtro de período contable (al tocar Período anterior desde "Todos" arranca en el mes actual)
    fireEvent.click(screen.getByRole('button', { name: 'Período anterior' }))

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/transactions?categoryId=cat-1&period=2026-11&offset=0&limit=50'
      )
    })

    expect(screen.getByText('Noviembre')).toBeInTheDocument()
    expect(screen.queryByText('Octubre')).not.toBeInTheDocument()

    // Botón reset vuelve a "Todos los movimientos"
    const resetBtn = screen.getByRole('button', { name: /borrar filtro/i })
    fireEvent.click(resetBtn)

    expect(screen.getByText('Todos los movimientos')).toBeInTheDocument()
    expect(screen.getByText('Octubre')).toBeInTheDocument()
  })

  it('carga movimientos anteriores al hacer clic en el botón de carga incremental', async () => {
    const initialTx = makeTx(1, { notes: 'Movimiento reciente' })
    const olderTx = makeTx(2, { date: '2026-09-01', accounting_period: '2026-09', notes: 'Movimiento anterior' })

    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ transactions: [olderTx], hasMore: false })
    } as Response)

    render(
      <CategoryDetailClient
        category={mockCategory}
        initialTransactions={[initialTx]}
        initialTotalCount={2}
        initialHasMore={true}
        todayStr="2026-11-27"
      />
    )

    const loadMoreBtn = screen.getByRole('button', { name: /cargar movimientos anteriores/i })
    fireEvent.click(loadMoreBtn)

    await waitFor(() => {
      expect(screen.getByText('Movimiento anterior')).toBeInTheDocument()
    })
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/transactions?categoryId=cat-1&offset=1&limit=30'
    )
    expect(screen.getByText('No hay más movimientos anteriores para mostrar.')).toBeInTheDocument()
  })

  it('quita el movimiento de la lista al eliminarlo o recategorizarlo', () => {
    const tx1 = makeTx(1, { notes: 'Item 1' })
    const tx2 = makeTx(2, { notes: 'Item 2' })

    render(
      <CategoryDetailClient
        category={mockCategory}
        initialTransactions={[tx1, tx2]}
        initialTotalCount={2}
        initialHasMore={false}
        todayStr="2026-11-27"
      />
    )

    // Eliminar tx-1
    fireEvent.click(screen.getByTestId('delete-tx-1'))
    expect(screen.queryByText('Item 1')).not.toBeInTheDocument()
    expect(screen.getByText('Item 2')).toBeInTheDocument()

    // Editar y cambiar de categoría tx-2
    fireEvent.click(screen.getByRole('button', { name: 'Editar movimiento' }))
    expect(screen.getByTestId('edit-tx-modal')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mover de categoría' }))
    expect(screen.queryByText('Item 2')).not.toBeInTheDocument()
  })

  it('soporta la vista virtual "Sin categoría" con chip rápido para asignar categoría', () => {
    const uncatTx = makeTx(1, { category_id: null, notes: 'Gasto sin clasificar' })

    render(
      <CategoryDetailClient
        category={{
          id: 'uncategorized',
          name: 'Sin categoría',
          icon: 'tag',
          color: 'pending',
          is_active: true
        }}
        isUncategorized={true}
        initialTransactions={[uncatTx]}
        initialTotalCount={1}
        initialHasMore={false}
        todayStr="2026-11-27"
      />
    )

    expect(screen.getByText('Sin categoría')).toBeInTheDocument()
    expect(screen.getByText('Por clasificar')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /editar categoría/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /\+ asignar categoría/i }))
    expect(screen.getByTestId('edit-tx-modal')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mover de categoría' }))
    expect(screen.getByText(/no te quedan movimientos sin categoría/i)).toBeInTheDocument()
  })
})
