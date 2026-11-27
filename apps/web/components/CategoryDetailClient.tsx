'use client'

import { useState, useMemo, useEffect, useCallback } from 'react'
import Link from 'next/link'
import {
  ArrowDownLeft,
  ArrowUpRight,
  SlidersHorizontal,
  ArrowRightLeft,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Edit2,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Tag,
  HelpCircle,
  WifiOff
} from 'lucide-react'
import { formatMoney } from '@/lib/currency'
import {
  calculateAccountingPeriod,
  formatAccountingPeriodLabel
} from '@/lib/ledger/builder'
import { resolveEffectiveAccountingPeriod } from '@/lib/ledger/settlement'
import {
  getCategoryIcon,
  getCategoryColorClasses,
  UNCATEGORIZED_CATEGORY_ID
} from '@/lib/categories/appearance'
import { ConfirmTransactionButton } from '@/components/ConfirmTransactionButton'
import { DeleteTransactionButton } from '@/components/DeleteTransactionButton'
import { EditTransactionModal } from '@/components/EditTransactionModal'
import { CategoryModal } from '@/components/CategoryModal'
import { PaginationControl } from '@/components/PaginationControl'
import { useOptionalLedger } from '@/lib/ledger/ledger-context'
import { useOnlineStatus } from '@/lib/hooks/use-online-status'
import type { Account, Category, MasterTransaction, Person } from '@/lib/types'
import type { UpdateTransactionInput } from '@/lib/ledger/types'

const PAGE_SIZE = 20
const LOAD_MORE_BATCH = 30

export interface CategoryDetailClientProps {
  category: Category
  isUncategorized?: boolean
  initialTransactions: MasterTransaction[]
  initialTotalCount: number
  initialHasMore: boolean
  initialAccounts?: (Account & { institutions?: { name: string } | null })[]
  initialCategories?: Category[]
  initialPeople?: Person[]
  initialPeriod?: string | null
  todayStr: string
}

export function CategoryDetailClient({
  category,
  isUncategorized = false,
  initialTransactions,
  initialTotalCount,
  initialHasMore,
  initialAccounts = [],
  initialCategories = [],
  initialPeople = [],
  initialPeriod = null,
  todayStr
}: CategoryDetailClientProps) {
  const ledger = useOptionalLedger()
  const isOnline = useOnlineStatus()
  const currentPeriod = todayStr.slice(0, 7)

  // Por defecto null => "Todos los movimientos"
  const [selectedPeriod, setSelectedPeriod] = useState<string | null>(initialPeriod)

  // Estado de movimientos cargados desde el servidor para la vista "Todos"
  const [allServerTransactions, setAllServerTransactions] =
    useState<MasterTransaction[]>(initialTransactions)
  const [allHasMore, setAllHasMore] = useState<boolean>(initialHasMore)
  const [allServerOffset, setAllServerOffset] = useState<number>(initialTransactions.length)
  const [totalCount, setTotalCount] = useState<number>(initialTotalCount)

  // Estado de movimientos cargados desde el servidor para un período específico
  const [periodServerTransactions, setPeriodServerTransactions] = useState<
    MasterTransaction[] | null
  >(null)
  const [periodHasMore, setPeriodHasMore] = useState<boolean>(false)
  const [periodServerOffset, setPeriodServerOffset] = useState<number>(0)
  const [loadingPeriod, setLoadingPeriod] = useState<boolean>(false)
  const [periodError, setPeriodError] = useState<string | null>(null)

  const [loadingMore, setLoadingMore] = useState<boolean>(false)
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState<number>(1)

  const [editingTx, setEditingTx] = useState<MasterTransaction | null>(null)
  const [categoryModalOpen, setCategoryModalOpen] = useState<boolean>(false)
  const [localEdits, setLocalEdits] = useState<Record<string, Partial<MasterTransaction>>>({})
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set())

  // Resolver la categoría más fresca (si se hidrató en LedgerContext o se editó)
  const resolvedCategory = useMemo(() => {
    if (isUncategorized) return category
    const fromLedger = ledger?.categories?.find((c) => c.id === category.id)
    return fromLedger ?? category
  }, [category, isUncategorized, ledger?.categories])

  const accountsById = useMemo(() => {
    const map = new Map<string, Account & { institutions?: { name: string } | null }>()
    for (const acc of initialAccounts) map.set(acc.id, acc)
    for (const acc of ledger?.accounts ?? []) {
      if (!map.has(acc.id)) map.set(acc.id, acc)
    }
    return map
  }, [initialAccounts, ledger?.accounts])

  const peopleById = useMemo(() => {
    const map = new Map<string, Person>()
    for (const p of initialPeople) map.set(p.id, p)
    for (const p of ledger?.people ?? []) map.set(p.id, p)
    return map
  }, [initialPeople, ledger?.people])

  const allCategories = useMemo(() => {
    if (ledger?.categories && ledger.categories.length > 0) return ledger.categories
    return initialCategories
  }, [initialCategories, ledger?.categories])

  const allPeople = useMemo(() => {
    if (ledger?.people && ledger.people.length > 0) return ledger.people
    return initialPeople
  }, [initialPeople, ledger?.people])

  const matchesCategory = useCallback(
    (t: MasterTransaction) => {
      if (isUncategorized) {
        return !t.category_id && (t.type === 'OUTCOME' || t.type === 'INCOME')
      }
      return t.category_id === category.id
    },
    [category.id, isUncategorized]
  )

  // Cargar movimientos de un período contable específico desde el servidor
  const fetchPeriodTransactions = useCallback(
    async (period: string) => {
      if (!isOnline) {
        setPeriodServerTransactions(null)
        setPeriodHasMore(false)
        setPeriodServerOffset(0)
        return
      }

      setLoadingPeriod(true)
      setPeriodError(null)
      try {
        const categoryParam = isUncategorized ? UNCATEGORIZED_CATEGORY_ID : category.id
        const res = await fetch(
          `/api/transactions?categoryId=${encodeURIComponent(categoryParam)}&period=${encodeURIComponent(period)}&offset=0&limit=50`
        )
        if (!res.ok) {
          throw new Error('No se pudieron cargar los movimientos del período.')
        }
        const data = await res.json()
        const rows: MasterTransaction[] = data.transactions ?? []
        setPeriodServerTransactions(rows)
        setPeriodHasMore(Boolean(data.hasMore))
        setPeriodServerOffset(rows.length)
      } catch (err: unknown) {
        setPeriodError(
          err instanceof Error ? err.message : 'Error al filtrar por período contable.'
        )
      } finally {
        setLoadingPeriod(false)
      }
    },
    [category.id, isOnline, isUncategorized]
  )

  useEffect(() => {
    if (selectedPeriod) {
      fetchPeriodTransactions(selectedPeriod)
    } else {
      setPeriodServerTransactions(null)
      setPeriodHasMore(false)
      setPeriodServerOffset(0)
      setPeriodError(null)
    }
    setCurrentPage(1)
  }, [selectedPeriod, fetchPeriodTransactions])

  // Combinar transacciones del servidor con las locales de LedgerContext (soporte offline + zero-wait)
  const transactions = useMemo<MasterTransaction[]>(() => {
    const baseServerList =
      selectedPeriod !== null
        ? periodServerTransactions !== null
          ? periodServerTransactions
          : allServerTransactions.filter(
              (t) => resolveEffectiveAccountingPeriod(t) === selectedPeriod
            )
        : allServerTransactions

    const byId = new Map<string, MasterTransaction>()
    for (const tx of baseServerList) {
      if (!removedIds.has(tx.id)) {
        byId.set(tx.id, tx)
      }
    }

    // Fusionar movimientos recientes de LedgerContext que pertenezcan a esta categoría y período
    if (ledger && ledger.recentTransactions.length > 0) {
      for (const local of ledger.recentTransactions) {
        if (removedIds.has(local.id)) continue
        const effectiveTx = localEdits[local.id] ? { ...local, ...localEdits[local.id] } : local
        if (!matchesCategory(effectiveTx)) {
          // Si en memoria local ya cambió de categoría, quitarlo si estaba
          byId.delete(local.id)
          continue
        }
        if (
          selectedPeriod !== null &&
          resolveEffectiveAccountingPeriod(effectiveTx) !== selectedPeriod
        ) {
          continue
        }
        byId.set(local.id, {
          ...byId.get(local.id),
          ...effectiveTx
        })
      }
    }

    const merged: MasterTransaction[] = []
    for (const tx of byId.values()) {
      const updated = localEdits[tx.id] ? { ...tx, ...localEdits[tx.id] } : tx
      if (!matchesCategory(updated)) continue
      if (
        selectedPeriod !== null &&
        resolveEffectiveAccountingPeriod(updated) !== selectedPeriod
      ) {
        continue
      }
      merged.push(updated)
    }

    return merged.sort((a, b) => b.date.localeCompare(a.date))
  }, [
    allServerTransactions,
    ledger,
    localEdits,
    matchesCategory,
    periodServerTransactions,
    removedIds,
    selectedPeriod
  ])

  const totalVisible = transactions.length
  const totalPages = Math.max(1, Math.ceil(totalVisible / PAGE_SIZE))

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages)
    }
  }, [currentPage, totalPages])

  const paginatedTransactions = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE
    return transactions.slice(start, start + PAGE_SIZE)
  }, [currentPage, transactions])

  // Resumen por divisa de los movimientos actualmente cargados
  const totalsByCurrency = useMemo(() => {
    const map = new Map<string, { outcome: number; income: number }>()
    for (const t of transactions) {
      const curr = t.currency_account
      const entry = map.get(curr) ?? { outcome: 0, income: 0 }
      const absAmt = Math.abs(Number(t.amount_account) || 0)
      if (t.type === 'OUTCOME') {
        entry.outcome += absAmt
      } else if (t.type === 'INCOME') {
        entry.income += absAmt
      } else {
        if (Number(t.amount_account) >= 0) entry.income += absAmt
        else entry.outcome += absAmt
      }
      map.set(curr, entry)
    }
    return Array.from(map.entries())
  }, [transactions])

  const hasMore = selectedPeriod !== null ? periodHasMore : allHasMore

  async function handleLoadMore() {
    if (!isOnline || loadingMore) return
    setLoadingMore(true)
    setLoadMoreError(null)
    try {
      const categoryParam = isUncategorized ? UNCATEGORIZED_CATEGORY_ID : category.id
      const currentOffset = selectedPeriod !== null ? periodServerOffset : allServerOffset
      const params = new URLSearchParams({
        categoryId: categoryParam,
        offset: String(currentOffset),
        limit: String(LOAD_MORE_BATCH)
      })
      if (selectedPeriod) {
        params.set('period', selectedPeriod)
      }

      const res = await fetch(`/api/transactions?${params.toString()}`)
      if (!res.ok) {
        throw new Error('No se pudieron cargar más movimientos.')
      }
      const data = await res.json()
      const nextRows: MasterTransaction[] = data.transactions ?? []

      if (selectedPeriod !== null) {
        setPeriodServerTransactions((prev) => {
          const existing = prev ?? []
          const seen = new Set(existing.map((t) => t.id))
          return [...existing, ...nextRows.filter((t) => !seen.has(t.id))]
        })
        setPeriodHasMore(Boolean(data.hasMore))
        setPeriodServerOffset((prev) => prev + nextRows.length)
      } else {
        setAllServerTransactions((prev) => {
          const seen = new Set(prev.map((t) => t.id))
          return [...prev, ...nextRows.filter((t) => !seen.has(t.id))]
        })
        setAllHasMore(Boolean(data.hasMore))
        setAllServerOffset((prev) => prev + nextRows.length)
      }
    } catch (err: unknown) {
      setLoadMoreError(
        err instanceof Error ? err.message : 'Error al cargar movimientos anteriores.'
      )
    } finally {
      setLoadingMore(false)
    }
  }

  function handleTransactionSaved(input: UpdateTransactionInput) {
    const movedOut = isUncategorized
      ? Boolean(input.categoryId)
      : input.categoryId !== undefined && input.categoryId !== category.id

    if (movedOut) {
      setRemovedIds((prev) => {
        const next = new Set(prev)
        next.add(input.transactionId)
        return next
      })
      setTotalCount((c) => Math.max(0, c - 1))
      setAllServerOffset((o) => Math.max(0, o - 1))
      if (selectedPeriod !== null) {
        setPeriodServerOffset((o) => Math.max(0, o - 1))
      }
      return
    }

    setLocalEdits((prev) => ({
      ...prev,
      [input.transactionId]: {
        ...(prev[input.transactionId] ?? {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.date !== undefined ? { date: input.date } : {}),
        ...(input.categoryId !== undefined ? { category_id: input.categoryId } : {}),
        ...(input.personId !== undefined ? { person_id: input.personId } : {}),
        ...(input.amountOriginal !== undefined
          ? { amount_original: input.amountOriginal }
          : {}),
        ...(input.amountAccount !== undefined
          ? { amount_account: input.amountAccount }
          : {})
      }
    }))
  }

  function handleTransactionDeleted(transactionId: string) {
    setRemovedIds((prev) => {
      const next = new Set(prev)
      next.add(transactionId)
      return next
    })
    setTotalCount((c) => Math.max(0, c - 1))
    setAllServerOffset((o) => Math.max(0, o - 1))
    if (selectedPeriod !== null) {
      setPeriodServerOffset((o) => Math.max(0, o - 1))
    }
  }

  function handlePrevPeriod() {
    setSelectedPeriod((prev) =>
      prev === null ? currentPeriod : calculateAccountingPeriod(prev, -1)
    )
  }

  function handleNextPeriod() {
    setSelectedPeriod((prev) =>
      prev === null
        ? calculateAccountingPeriod(currentPeriod, 1)
        : calculateAccountingPeriod(prev, 1)
    )
  }

  function handleResetPeriod() {
    setSelectedPeriod(null)
  }

  const IconComp = isUncategorized ? HelpCircle : getCategoryIcon(resolvedCategory.icon)
  const colorClass = isUncategorized
    ? 'bg-pending/15 text-pending border-pending/30'
    : getCategoryColorClasses(resolvedCategory.color)
  const isActive = resolvedCategory.is_active !== false

  const displayedCount = selectedPeriod !== null ? totalVisible : Math.max(totalCount, totalVisible)

  return (
    <div className="space-y-6">
      {/* Navegación superior */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <Link
            href="/categories"
            className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text-primary transition"
          >
            <span>←</span>
            <span>Volver a Categorías</span>
          </Link>

          <div className="flex items-center gap-2">
            {!isUncategorized && (
              <button
                type="button"
                onClick={() => setCategoryModalOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary hover:text-text-primary border border-border px-3 py-1.5 rounded-control bg-surface-1 hover:bg-surface-2 transition"
              >
                <Pencil size={13} />
                <span>Editar categoría</span>
              </button>
            )}
            <Link
              href="/transactions/new"
              className="inline-flex items-center gap-1.5 bg-accent text-[color:var(--on-accent)] text-xs font-medium px-3 py-1.5 rounded-control hover:opacity-90 transition"
            >
              <Plus size={14} />
              <span>Cargar movimiento</span>
            </Link>
          </div>
        </div>

        {/* Barra de Control Superior: Selector de Período Contable (patrón /people con default Todos + Reset) */}
        <div className="bg-surface-1 border border-border rounded-card p-3.5 mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-text-muted flex items-center gap-1.5">
              <Calendar size={14} className="text-accent" />
              <span>Período contable:</span>
            </span>
            <div className="inline-flex items-center bg-surface-2 border border-border rounded-control p-0.5">
              <button
                type="button"
                onClick={handlePrevPeriod}
                aria-label="Período anterior"
                className="p-1.5 text-text-secondary hover:text-text-primary rounded-control hover:bg-surface-1 transition"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="px-3 text-xs font-display font-semibold text-text-primary min-w-[150px] text-center">
                {selectedPeriod
                  ? formatAccountingPeriodLabel(selectedPeriod)
                  : 'Todos los movimientos'}
              </span>
              <button
                type="button"
                onClick={handleNextPeriod}
                aria-label="Período siguiente"
                className="p-1.5 text-text-secondary hover:text-text-primary rounded-control hover:bg-surface-1 transition"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            {selectedPeriod !== null && (
              <button
                type="button"
                onClick={handleResetPeriod}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-text-secondary hover:text-text-primary border border-border bg-surface-2 hover:bg-surface-1 px-2.5 py-1 rounded-control transition"
              >
                <RotateCcw size={12} />
                <span>Borrar filtro</span>
              </button>
            )}

            {selectedPeriod !== null && selectedPeriod !== currentPeriod && (
              <button
                type="button"
                onClick={() => setSelectedPeriod(currentPeriod)}
                className="text-[11px] font-medium text-accent hover:underline px-1.5 py-1"
              >
                Volver a {formatAccountingPeriodLabel(currentPeriod)}
              </button>
            )}
          </div>

          {loadingPeriod && (
            <span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
              <Loader2 size={13} className="animate-spin text-accent" />
              <span>Actualizando período...</span>
            </span>
          )}
        </div>

        {/* Tarjeta de Cabecera de Categoría */}
        <div className="bg-surface-1 border border-border rounded-card p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <span className={`p-2.5 rounded-control border ${colorClass} shrink-0`}>
              <IconComp size={20} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary truncate">
                  {resolvedCategory.name}
                </h1>
                {isUncategorized && (
                  <span className="text-[10px] font-medium tracking-wide uppercase px-2 py-0.5 rounded-full bg-pending/15 text-pending border border-pending/30">
                    Por clasificar
                  </span>
                )}
                {!isUncategorized && !isActive && (
                  <span className="text-[10px] font-medium tracking-wide uppercase px-2 py-0.5 rounded-full bg-surface-2 text-text-muted border border-border">
                    Inactiva
                  </span>
                )}
              </div>
              <p className="text-xs text-text-muted mt-1">
                {displayedCount} {displayedCount === 1 ? 'movimiento' : 'movimientos'}{' '}
                {selectedPeriod
                  ? `en ${formatAccountingPeriodLabel(selectedPeriod)}`
                  : 'registrados'}
                {isUncategorized &&
                  ' · Editá cualquiera para asignarle su categoría y sacarlo de esta lista.'}
              </p>
            </div>
          </div>

          {totalsByCurrency.length > 0 && (
            <div className="sm:text-right space-y-1 shrink-0">
              <p className="text-[11px] uppercase tracking-wider font-medium text-text-muted">
                {hasMore ? 'Total cargado' : 'Total'}
              </p>
              <div className="space-y-0.5">
                {totalsByCurrency.map(([curr, totals]) => (
                  <div key={curr} className="flex sm:justify-end items-center gap-2 flex-wrap">
                    {totals.outcome > 0 && (
                      <span className="font-mono tabular-nums amount text-base font-semibold text-expense">
                        -{formatMoney(totals.outcome, curr)}
                      </span>
                    )}
                    {totals.income > 0 && (
                      <span className="font-mono tabular-nums amount text-base font-semibold text-income">
                        +{formatMoney(totals.income, curr)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {periodError && (
        <div className="p-3 text-xs bg-expense/10 text-expense border border-expense/20 rounded-control">
          {periodError}
        </div>
      )}

      {/* Listado de Movimientos */}
      {totalVisible === 0 && !loadingPeriod ? (
        <div className="bg-surface-1 border border-border rounded-card p-8 text-center space-y-2">
          <p className="text-sm font-medium text-text-primary">
            {selectedPeriod
              ? `No hay movimientos en ${formatAccountingPeriodLabel(selectedPeriod)}.`
              : isUncategorized
              ? '¡Excelente! No te quedan movimientos sin categoría.'
              : `Todavía no tenés movimientos en ${resolvedCategory.name}.`}
          </p>
          <p className="text-xs text-text-muted">
            {selectedPeriod ? (
              <button
                type="button"
                onClick={handleResetPeriod}
                className="text-accent font-medium hover:underline"
              >
                Borrar el filtro para ver todos los movimientos
              </button>
            ) : isUncategorized ? (
              <Link href="/categories" className="text-accent font-medium hover:underline">
                Volver al catálogo de categorías
              </Link>
            ) : (
              <Link href="/transactions/new" className="text-accent font-medium hover:underline">
                Cargá el primero ahora
              </Link>
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-surface-1 border border-border rounded-card divide-y divide-border px-4 py-1">
            {paginatedTransactions.map((t) => {
              const isOutcome = t.type === 'OUTCOME'
              const isIncome = t.type === 'INCOME'
              const isAdjustment = t.type === 'ADJUSTMENT'
              const isTransfer = t.type === 'TRANSFER'
              const isPositiveAdj = isAdjustment && t.amount_account >= 0
              const isTransferIn = isTransfer && t.amount_account >= 0
              const isPending = t.status === 'PENDING'
              const account = t.account_id ? accountsById.get(t.account_id) : null
              const person = t.person_id ? peopleById.get(t.person_id) : null
              const isThirdParty = Boolean(
                person && person.name.trim().toLowerCase() !== 'personal'
              )

              return (
                <div key={t.id} className="flex items-center justify-between py-3 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        isOutcome
                          ? 'bg-expense/10 text-expense'
                          : isIncome
                          ? 'bg-income/10 text-income'
                          : isAdjustment
                          ? 'bg-pending/15 text-pending'
                          : 'bg-accent/15 text-accent'
                      }`}
                    >
                      {isOutcome && <ArrowUpRight size={16} />}
                      {isIncome && <ArrowDownLeft size={16} />}
                      {isAdjustment && <SlidersHorizontal size={14} />}
                      {isTransfer && <ArrowRightLeft size={14} />}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-medium text-text-primary truncate">
                          {t.notes ??
                            (isAdjustment
                              ? 'Ajuste de saldo'
                              : isTransfer
                              ? 'Transferencia'
                              : 'Movimiento')}
                        </p>
                        {isAdjustment && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-surface-2 text-text-muted font-medium">
                            Ajuste
                          </span>
                        )}
                        {isTransfer && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-surface-2 text-accent font-medium">
                            Transferencia
                          </span>
                        )}
                        {isPending && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-pending/15 text-pending font-medium">
                            Pendiente
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <p className="text-xs text-text-muted">{t.date}</p>
                        {t.accounting_period && (
                          <>
                            <span className="text-xs text-text-muted">·</span>
                            <span className="font-mono text-[11px] text-text-secondary">
                              Resumen {formatAccountingPeriodLabel(t.accounting_period)}
                            </span>
                          </>
                        )}
                        {account && (
                          <>
                            <span className="text-xs text-text-muted">·</span>
                            <Link
                              href={`/accounts/${account.id}`}
                              className="text-xs text-text-secondary hover:text-accent transition"
                            >
                              {account.name}
                            </Link>
                          </>
                        )}
                        {isUncategorized && (
                          <button
                            type="button"
                            onClick={() => setEditingTx(t)}
                            className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-pending/15 text-pending border border-pending/30 hover:bg-pending/25 transition"
                            title="Asignar categoría a este movimiento"
                          >
                            <Tag size={10} />
                            <span>+ Asignar categoría</span>
                          </button>
                        )}
                        {isThirdParty && person && (
                          <>
                            <span className="text-xs text-text-muted">·</span>
                            <span className="text-xs font-medium text-accent">
                              {person.name}
                            </span>
                          </>
                        )}
                        {t.installment_total > 1 && (
                          <span className="text-[10px] font-medium bg-pending/15 text-pending px-2 py-0.5 rounded-full">
                            Cuota {t.installment_current} de {t.installment_total}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isPending && t.date <= todayStr && (
                      <ConfirmTransactionButton transactionId={t.id} />
                    )}
                    <p
                      className={`font-mono text-sm font-semibold tabular-nums amount ${
                        isOutcome ||
                        (isAdjustment && !isPositiveAdj) ||
                        (isTransfer && !isTransferIn)
                          ? isPending
                            ? 'text-expense/75'
                            : 'text-expense'
                          : isPending
                          ? 'text-income/75'
                          : 'text-income'
                      }`}
                    >
                      {isOutcome
                        ? '-'
                        : isAdjustment
                        ? isPositiveAdj
                          ? '+'
                          : '-'
                        : isTransfer
                        ? isTransferIn
                          ? '+'
                          : '-'
                        : '+'}
                      {formatMoney(Math.abs(t.amount_account), t.currency_account)}
                    </p>
                    <button
                      type="button"
                      onClick={() => setEditingTx(t)}
                      aria-label="Editar movimiento"
                      title="Editar movimiento"
                      className="p-1.5 rounded-control text-text-muted hover:text-accent hover:bg-surface-2 transition"
                    >
                      <Edit2 size={14} />
                    </button>
                    <DeleteTransactionButton
                      transactionId={t.id}
                      onDeleted={handleTransactionDeleted}
                    />
                  </div>
                </div>
              )
            })}
          </div>

          {/* Controles de paginación */}
          <PaginationControl
            currentPage={currentPage}
            totalItems={totalVisible}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
            itemLabel="movimientos"
          />

          {loadMoreError && (
            <p className="text-center text-xs text-expense">{loadMoreError}</p>
          )}

          {/* Botón de Cargar más movimientos */}
          {hasMore ? (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore || !isOnline}
                className="flex items-center gap-2 px-4 py-2 text-xs font-medium bg-surface-1 border border-border rounded-control text-text-secondary hover:text-text-primary hover:bg-surface-2 transition disabled:opacity-50"
              >
                {loadingMore ? (
                  <>
                    <Loader2 size={14} className="animate-spin text-accent" />
                    Cargando movimientos anteriores...
                  </>
                ) : !isOnline ? (
                  <>
                    <WifiOff size={14} className="text-text-muted" />
                    Sin conexión para cargar movimientos anteriores
                  </>
                ) : (
                  <>
                    <ChevronDown size={14} />
                    Cargar movimientos anteriores
                  </>
                )}
              </button>
            </div>
          ) : (
            <p className="text-center text-xs text-text-muted pt-2">
              No hay más movimientos anteriores para mostrar.
            </p>
          )}
        </div>
      )}

      {editingTx && (
        <EditTransactionModal
          transaction={editingTx}
          onClose={() => setEditingTx(null)}
          categories={allCategories}
          people={allPeople}
          onSaved={handleTransactionSaved}
        />
      )}

      {!isUncategorized && (
        <CategoryModal
          isOpen={categoryModalOpen}
          onClose={() => setCategoryModalOpen(false)}
          categoryToEdit={resolvedCategory}
        />
      )}
    </div>
  )
}
