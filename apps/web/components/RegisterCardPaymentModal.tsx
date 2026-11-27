'use client'

import { useState, useEffect, useMemo } from 'react'
import { CreditCard, X, Check, AlertCircle, CalendarClock } from 'lucide-react'
import { fetchExchangeRate } from '@/app/(protected)/transactions/new/actions'
import { formatMoney } from '@/lib/currency'
import { calculateAccountingPeriod, formatAccountingPeriodLabel } from '@/lib/ledger/builder'
import { getCachedRate } from '@/lib/storage/fx-cache'
import type { Account } from '@/lib/types'
import { useOptionalLedger } from '@/lib/ledger/ledger-context'

interface RegisterCardPaymentModalProps {
  cardAccount: {
    id: string
    name: string
    currency_native: string
    closing_day?: number | null
    institution_id?: string
  }
  currentBalance: number
  fundingAccounts: (Account & { institutions?: { name: string } | null })[]
  initialPeriod?: string
  /** Monto neto a pagar por moneda en el período seleccionado (considerando reintegros, pagos y arrastre) */
  periodDueByCurrency?: Record<string, number>
  /** Saldo a favor remanente por moneda en el período seleccionado */
  periodCreditBalanceByCurrency?: Record<string, number>
}

function resolveDefaultPaymentPeriod(
  todayStr: string,
  closingDay?: number | null,
  initialPeriod?: string
): string {
  if (initialPeriod && /^\d{4}-\d{2}$/.test(initialPeriod)) {
    return initialPeriod
  }
  const currentMonth = todayStr.slice(0, 7)
  const day = Number(todayStr.slice(8, 10))
  // Si estamos en los primeros 10 días del mes o antes de la fecha de cierre,
  // el resumen que se suele pagar es el del mes anterior recién cerrado
  const threshold = closingDay && closingDay > 1 ? Math.min(closingDay, 15) : 10
  if (!isNaN(day) && day <= threshold) {
    return calculateAccountingPeriod(currentMonth, -1)
  }
  return currentMonth
}

export function RegisterCardPaymentModal({
  cardAccount,
  currentBalance,
  fundingAccounts,
  initialPeriod,
  periodDueByCurrency,
  periodCreditBalanceByCurrency
}: RegisterCardPaymentModalProps) {
  const ledger = useOptionalLedger()
  const [isOpen, setIsOpen] = useState(false)
  const availableFunding = useMemo(
    () => fundingAccounts.filter((a) => a.id !== cardAccount.id && a.is_active),
    [fundingAccounts, cardAccount.id]
  )

  const cardCurrency = cardAccount.currency_native

  // Monedas disponibles para pagar el resumen: moneda nativa de la tarjeta, USD (si difiere) y cualquier otra con saldo pendiente
  const paymentCurrencies = useMemo(() => {
    const set = new Set<string>([cardCurrency])
    if (cardCurrency !== 'USD') set.add('USD')
    if (periodDueByCurrency) {
      for (const [curr, amt] of Object.entries(periodDueByCurrency)) {
        if (amt > 0) set.add(curr)
      }
    }
    return Array.from(set)
  }, [cardCurrency, periodDueByCurrency])

  // Deuda global de fallback cuando el llamador no provee desglose por período
  const effectiveBalance = ledger ? ledger.getBalance(cardAccount.id) : currentBalance
  const globalDebtFallback = effectiveBalance < 0 ? Math.abs(effectiveBalance) : 0

  const [paymentCurrency, setPaymentCurrency] = useState<string>(cardCurrency)
  const [sourceAccountId, setSourceAccountId] = useState(availableFunding[0]?.id ?? '')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [accountingPeriod, setAccountingPeriod] = useState(() =>
    resolveDefaultPaymentPeriod(new Date().toISOString().slice(0, 10), cardAccount.closing_day, initialPeriod)
  )
  const [notes, setNotes] = useState(() => {
    const period = resolveDefaultPaymentPeriod(
      new Date().toISOString().slice(0, 10),
      cardAccount.closing_day,
      initialPeriod
    )
    return `Pago de tarjeta de crédito ${cardAccount.name} · Resumen ${formatAccountingPeriodLabel(period)}`
  })

  // Tasa FX entre cuenta origen y moneda del pago (1 sourceCurrency = rate paymentCurrency)
  const [rate, setRate] = useState(1)
  const [manualRateInput, setManualRateInput] = useState('')
  const [rateOverridden, setRateOverridden] = useState(false)
  const [rateError, setRateError] = useState<string | null>(null)

  // Tasa referencial entre moneda del pago y moneda nativa de la tarjeta (para amount_account interno)
  const [cardRefRate, setCardRefRate] = useState(1)

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const currentMonthPeriod = date.slice(0, 7)
  const prevMonthPeriod = calculateAccountingPeriod(currentMonthPeriod, -1)

  const selectedSource = availableFunding.find((a) => a.id === sourceAccountId)
  const sourceCurrency = selectedSource?.currency_native ?? paymentCurrency

  // Monto a pagar sugerido para la moneda actualmente seleccionada
  const getDueForCurrency = (curr: string): number => {
    if (periodDueByCurrency) {
      return Math.max(0, periodDueByCurrency[curr] ?? 0)
    }
    return curr === cardCurrency ? globalDebtFallback : 0
  }

  const currentDueForSelectedCurrency = getDueForCurrency(paymentCurrency)
  const currentCreditForSelectedCurrency = periodCreditBalanceByCurrency?.[paymentCurrency] ?? 0

  // Escape key handler
  useEffect(() => {
    if (!isOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setIsOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen])

  // Tipo de cambio entre cuenta origen y moneda de pago (solo cuando difieren)
  useEffect(() => {
    if (!isOpen) return
    if (sourceCurrency === paymentCurrency) {
      setRate(1)
      setManualRateInput('')
      setRateOverridden(false)
      setRateError(null)
      return
    }
    let cancelled = false
    const cached = getCachedRate(sourceCurrency, paymentCurrency)
    if (cached && cached.rate > 0) {
      setRate(cached.rate)
      setManualRateInput(cached.rate.toFixed(4))
    }
    fetchExchangeRate(sourceCurrency, paymentCurrency, date)
      .then((r) => {
        if (cancelled) return
        setRate(r)
        setManualRateInput(r.toFixed(4))
        setRateOverridden(false)
        setRateError(null)
      })
      .catch(() => {
        if (cancelled) return
        setRateError('No pudimos obtener la cotización. Podés ingresarla manualmente.')
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, sourceCurrency, paymentCurrency, date])

  // Tasa referencial entre moneda del pago y moneda nativa de la tarjeta (para consistencia de límite y saldo nativo)
  useEffect(() => {
    if (!isOpen) return
    if (paymentCurrency === cardCurrency) {
      setCardRefRate(1)
      return
    }
    let cancelled = false
    const cached = getCachedRate(paymentCurrency, cardCurrency)
    if (cached && cached.rate > 0) {
      setCardRefRate(cached.rate)
    }
    fetchExchangeRate(paymentCurrency, cardCurrency, date)
      .then((r) => {
        if (!cancelled && r > 0) setCardRefRate(r)
      })
      .catch(() => {
        // Mantiene caché local o fallback sin bloquear el registro offline
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, paymentCurrency, cardCurrency, date])

  function handlePeriodChange(newPeriod: string) {
    setAccountingPeriod(newPeriod)
    setNotes(`Pago de tarjeta de crédito ${cardAccount.name} · Resumen ${formatAccountingPeriodLabel(newPeriod)}`)
  }

  function selectPaymentCurrency(nextCurrency: string) {
    setPaymentCurrency(nextCurrency)
    const due = getDueForCurrency(nextCurrency)
    setAmount(due > 0 ? due.toFixed(2) : '')
    setRateOverridden(false)
    setRateError(null)

    // Si hay una cuenta origen en la misma divisa, sugerirla automáticamente para pago 1:1 sin FX
    const currentSrc = availableFunding.find((a) => a.id === sourceAccountId)
    if (!currentSrc || currentSrc.currency_native !== nextCurrency) {
      const matchingAccount = availableFunding.find((a) => a.currency_native === nextCurrency)
      if (matchingAccount) {
        setSourceAccountId(matchingAccount.id)
      }
    }
  }

  function handleOpen() {
    const today = new Date().toISOString().slice(0, 10)
    const suggestedPeriod = resolveDefaultPaymentPeriod(today, cardAccount.closing_day, initialPeriod)
    setAccountingPeriod(suggestedPeriod)

    // Elegir moneda inicial: preferir moneda con deuda pendiente (priorizando moneda nativa)
    let defaultCurrency = cardCurrency
    if (periodDueByCurrency) {
      if ((periodDueByCurrency[cardCurrency] ?? 0) > 0) {
        defaultCurrency = cardCurrency
      } else {
        const firstWithDue = paymentCurrencies.find((c) => (periodDueByCurrency[c] ?? 0) > 0)
        if (firstWithDue) defaultCurrency = firstWithDue
      }
    }
    setPaymentCurrency(defaultCurrency)

    // Preseleccionar cuenta origen coincidente en divisa si existe
    const matchingAccount = availableFunding.find((a) => a.currency_native === defaultCurrency)
    setSourceAccountId(matchingAccount?.id ?? availableFunding[0]?.id ?? '')

    const initialDue = getDueForCurrency(defaultCurrency)
    setAmount(initialDue > 0 ? initialDue.toFixed(2) : '')
    setDate(today)
    setNotes(`Pago de tarjeta de crédito ${cardAccount.name} · Resumen ${formatAccountingPeriodLabel(suggestedPeriod)}`)
    setRateOverridden(false)
    setRateError(null)
    setError(null)
    setSuccess(false)
    setIsOpen(true)
  }

  const amountNum = parseFloat(amount) || 0
  const parsedManualRate = parseFloat(manualRateInput)
  const effectiveFxRate =
    sourceCurrency === paymentCurrency
      ? 1
      : rateOverridden && !isNaN(parsedManualRate) && parsedManualRate > 0
      ? parsedManualRate
      : rate

  const sourceDebit =
    sourceCurrency === paymentCurrency
      ? amountNum
      : effectiveFxRate > 0
      ? amountNum / effectiveFxRate
      : 0

  const cardNativeAmount =
    paymentCurrency === cardCurrency
      ? amountNum
      : Math.round(amountNum * (cardRefRate > 0 ? cardRefRate : 1) * 100) / 100

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!sourceAccountId || !selectedSource) {
      setError('Seleccioná una cuenta de origen para pagar.')
      return
    }
    if (amountNum <= 0) {
      setError('El monto a pagar debe ser mayor a cero.')
      return
    }
    if (sourceCurrency !== paymentCurrency && effectiveFxRate <= 0) {
      setError('Ingresá una cotización válida mayor a cero.')
      return
    }

    setSaving(true)
    setError(null)

    try {
      if (!ledger) {
        throw new Error('El sistema contable no está disponible.')
      }

      const cardInstitutionId =
        (cardAccount as any).institution_id ||
        ledger.accounts.find((a) => a.id === cardAccount.id)?.institution_id ||
        ''

      await ledger.addTransfer({
        fromAccount: {
          id: selectedSource.id,
          name: selectedSource.name,
          currency_native: sourceCurrency,
          institution_id: selectedSource.institution_id,
          type: selectedSource.type
        },
        toAccount: {
          id: cardAccount.id,
          name: cardAccount.name,
          currency_native: cardCurrency,
          institution_id: cardInstitutionId,
          type: 'credit_card'
        },
        amountOriginal: amountNum,
        currencyOriginal: paymentCurrency,
        amountFrom: Math.round(sourceDebit * 100) / 100,
        amountTo: cardNativeAmount,
        feeAmount: 0,
        exchangeRate: sourceCurrency === paymentCurrency ? 1 : effectiveFxRate,
        rateOverridden: sourceCurrency === paymentCurrency ? false : rateOverridden,
        date,
        accountingPeriod,
        targetAccountingPeriod: accountingPeriod,
        notes:
          notes.trim() ||
          `Pago de tarjeta de crédito ${cardAccount.name} · Resumen ${formatAccountingPeriodLabel(accountingPeriod)}`
      })

      setSuccess(true)
      setTimeout(() => {
        setIsOpen(false)
        setSuccess(false)
      }, 700)
    } catch (err: any) {
      setError(err?.message || 'No se pudo registrar el pago. Intentá de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1.5 bg-accent text-[color:var(--on-accent)] text-xs font-medium px-3.5 py-2 rounded-control hover:opacity-90 transition shadow-sm"
      >
        <CreditCard size={14} />
        <span>Registrar pago</span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Registrar pago de tarjeta de crédito"
        >
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={() => !saving && setIsOpen(false)} />

          {/* Modal Content */}
          <div className="relative w-full md:max-w-[460px] bg-surface-1 border-t md:border border-border rounded-t-card md:rounded-card p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div>
                <h2 className="font-display text-base font-semibold text-text-primary flex items-center gap-2">
                  <CreditCard size={17} className="text-accent" />
                  <span>Registrar pago de tarjeta de crédito</span>
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  {cardAccount.name} · {cardCurrency}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                disabled={saving}
                aria-label="Cerrar"
                className="text-text-muted hover:text-text-primary p-1 rounded-md hover:bg-surface-2 transition"
              >
                <X size={18} />
              </button>
            </div>

            {error && (
              <div className="bg-expense/10 border border-expense/30 text-expense text-xs p-3 rounded-control">
                {error}
              </div>
            )}

            {success && (
              <div className="bg-income/10 border border-income/30 text-income text-xs p-3 rounded-control flex items-center gap-2 font-medium">
                <Check size={16} />
                <span>Pago registrado exitosamente</span>
              </div>
            )}

            {/* Selector de moneda del pago (bimonetario: moneda local / USD) */}
            {paymentCurrencies.length > 1 && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-text-secondary">
                  Moneda del pago
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {paymentCurrencies.map((curr) => {
                    const isSelected = paymentCurrency === curr
                    const due = getDueForCurrency(curr)
                    const credit = periodCreditBalanceByCurrency?.[curr] ?? 0
                    return (
                      <button
                        key={curr}
                        type="button"
                        onClick={() => selectPaymentCurrency(curr)}
                        className={`py-2 px-3 rounded-control text-left border transition flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-accent/15 border-accent text-accent'
                            : 'bg-surface-0 border-border text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        <span className="font-mono text-xs font-bold">{curr}</span>
                        <span className="font-mono tabular-nums amount text-[11px] font-medium">
                          {credit > 0
                            ? `A favor ${formatMoney(credit, curr)}`
                            : due > 0
                            ? formatMoney(due, curr)
                            : formatMoney(0, curr)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Estado de Deuda de la Tarjeta en la moneda elegida */}
            <div className="bg-surface-2/60 border border-border/80 rounded-control p-3 flex justify-between items-center">
              <div>
                <span className="text-xs text-text-secondary font-medium block">
                  {currentCreditForSelectedCurrency > 0
                    ? `Saldo a favor en ${paymentCurrency}`
                    : periodDueByCurrency
                    ? `Saldo a pagar en ${paymentCurrency}`
                    : 'Deuda actual a pagar'}
                </span>
                <span className="text-[11px] text-text-muted">
                  {currentCreditForSelectedCurrency > 0
                    ? 'Cubierto por reintegros o saldo a favor'
                    : currentDueForSelectedCurrency > 0
                    ? 'Neto pendiente del ciclo'
                    : 'Al día / sin saldo deudor'}
                </span>
              </div>
              <span
                className={`font-mono tabular-nums amount text-base font-semibold ${
                  currentCreditForSelectedCurrency > 0
                    ? 'text-income'
                    : currentDueForSelectedCurrency > 0
                    ? 'text-expense'
                    : 'text-income'
                }`}
              >
                {currentCreditForSelectedCurrency > 0
                  ? `+${formatMoney(currentCreditForSelectedCurrency, paymentCurrency)}`
                  : formatMoney(currentDueForSelectedCurrency, paymentCurrency)}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Cuenta de origen (de dónde sale el dinero) */}
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">
                  Pagar desde (cuenta origen)
                </label>
                {availableFunding.length === 0 ? (
                  <div className="text-xs text-expense p-2 bg-expense/10 rounded-control flex items-center gap-1.5">
                    <AlertCircle size={14} />
                    <span>No tenés otras cuentas activas disponibles para pagar.</span>
                  </div>
                ) : (
                  <select
                    value={sourceAccountId}
                    onChange={(e) => setSourceAccountId(e.target.value)}
                    className="w-full text-xs"
                    required
                  >
                    {availableFunding.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.institutions?.name ? `${a.institutions.name} · ` : ''}
                        {a.name} ({a.currency_native})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Monto a pagar */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-medium text-text-secondary">Monto a pagar</label>
                  {currentDueForSelectedCurrency > 0 && (
                    <button
                      type="button"
                      onClick={() => setAmount(currentDueForSelectedCurrency.toFixed(2))}
                      className="text-[11px] text-accent hover:underline font-medium"
                    >
                      Pagar total ({formatMoney(currentDueForSelectedCurrency, paymentCurrency)})
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                    autoFocus
                    className="w-full font-mono text-base pr-16"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono font-medium text-text-muted">
                    {paymentCurrency}
                  </span>
                </div>
              </div>

              {/* Confirmación directa 1:1 cuando se paga en otra moneda (ej. USD -> USD) sin conversión */}
              {sourceCurrency === paymentCurrency && paymentCurrency !== cardCurrency && amountNum > 0 && (
                <div className="bg-income/10 border border-income/30 rounded-control p-3 text-xs space-y-1">
                  <div className="flex justify-between items-baseline">
                    <span className="text-income font-medium">
                      Pago directo en {paymentCurrency} (sin conversión)
                    </span>
                    <span className="font-mono tabular-nums amount font-semibold text-income">
                      -{formatMoney(amountNum, sourceCurrency)}
                    </span>
                  </div>
                  <p className="text-[11px] text-text-muted">
                    Se debitará exactamente {formatMoney(amountNum, sourceCurrency)} de tu{' '}
                    {selectedSource?.name}.
                  </p>
                </div>
              )}

              {/* Tasa FX si la moneda de la cuenta origen difiere de la moneda del pago */}
              {sourceCurrency !== paymentCurrency && (
                <div className="bg-surface-0 border border-border/80 rounded-control p-3 text-xs space-y-2">
                  <div className="flex justify-between items-center gap-2 text-text-secondary">
                    <span>
                      Cotización (1 {sourceCurrency} → {paymentCurrency})
                    </span>
                    <input
                      type="number"
                      step="0.0001"
                      aria-label="Cotización aplicada"
                      value={manualRateInput || effectiveFxRate.toFixed(4)}
                      onChange={(e) => {
                        setManualRateInput(e.target.value)
                        setRateOverridden(true)
                      }}
                      className="w-28 text-right font-mono text-xs py-1 px-2 bg-surface-1 border border-border rounded-control"
                    />
                  </div>
                  {amountNum > 0 && (
                    <div className="flex justify-between items-baseline pt-1.5 border-t border-border/60">
                      <span className="text-text-secondary font-medium">
                        Se debitará de tu {selectedSource?.name}
                      </span>
                      <span className="font-mono tabular-nums amount text-sm font-semibold text-expense">
                        -{formatMoney(sourceDebit, sourceCurrency)}
                      </span>
                    </div>
                  )}
                  {rateError && <p className="text-[11px] text-expense">{rateError}</p>}
                </div>
              )}

              {/* Fecha */}
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">Fecha del pago</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full text-xs"
                  required
                />
              </div>

              {/* Mes contable a cancelar (imputación en el estado de cuenta de la tarjeta) */}
              <div className="bg-surface-0 border border-border/80 rounded-control p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-text-secondary flex items-center gap-1.5">
                    <CalendarClock size={14} className="text-accent" />
                    <span>Resumen a cancelar (mes contable)</span>
                  </label>
                  {cardAccount.closing_day && (
                    <span className="text-[10px] text-text-muted font-mono">
                      Cierre: día {cardAccount.closing_day}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handlePeriodChange(prevMonthPeriod)}
                    className={`py-2 px-2.5 rounded-control text-xs font-medium border transition ${
                      accountingPeriod === prevMonthPeriod
                        ? 'bg-accent/15 border-accent text-accent font-semibold'
                        : 'bg-surface-1 border-border text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    Mes anterior ({formatAccountingPeriodLabel(prevMonthPeriod)})
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePeriodChange(currentMonthPeriod)}
                    className={`py-2 px-2.5 rounded-control text-xs font-medium border transition ${
                      accountingPeriod === currentMonthPeriod
                        ? 'bg-accent/15 border-accent text-accent font-semibold'
                        : 'bg-surface-1 border-border text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    Mes actual ({formatAccountingPeriodLabel(currentMonthPeriod)})
                  </button>
                </div>

                <div className="flex items-center justify-between text-[11px] text-text-muted pt-1 border-t border-border/50">
                  <span>¿Otro mes?</span>
                  <input
                    type="month"
                    value={accountingPeriod}
                    onChange={(e) => e.target.value && handlePeriodChange(e.target.value)}
                    className="text-xs py-0.5 px-2 bg-surface-1 border border-border rounded-control font-mono"
                  />
                </div>

                <p className="text-[11px] text-text-muted">
                  El dinero sale de tu cuenta en la fecha de pago, amortizando contablemente el resumen de{' '}
                  <span className="font-semibold text-text-secondary">
                    {formatAccountingPeriodLabel(accountingPeriod)}
                  </span>
                  .
                </p>
              </div>

              {/* Notas */}
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">Descripción / Comprobante</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={`Pago de tarjeta de crédito ${cardAccount.name}`}
                  className="w-full text-xs"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-control text-xs font-medium border border-border text-text-secondary hover:bg-surface-2 transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || amountNum <= 0 || availableFunding.length === 0}
                  className="flex-1 py-2.5 rounded-control text-xs font-medium bg-accent text-[color:var(--on-accent)] hover:opacity-90 transition disabled:opacity-50"
                >
                  {saving ? 'Procesando pago...' : 'Registrar pago'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
