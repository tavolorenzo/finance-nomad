import { calculateAccountingPeriod, formatAccountingPeriodLabel } from '@/lib/ledger/builder'
import type { Account, Category, Institution, MasterTransaction, Person } from '@/lib/types'

export type CardBrand = 'VISA' | 'AMEX' | 'MASTERCARD' | 'MAESTRO'

export interface CardAccountWithInstitution extends Account {
  institutions?: Institution | { id?: string; name: string; is_active?: boolean } | null
}

export interface ClosingInfo {
  closingDay: number
  nextClosingDate: string
  daysUntilClosing: number
  label: string
}

export interface CardCurrencyStatementDetail {
  currency: string
  /** Consumos (OUTCOME) brutos del período */
  spend: number
  /** Reintegros (INCOME) y ajustes positivos del período */
  credits: number
  /** Pagos (TRANSFER > 0) imputados al período */
  payments: number
  /** Saldo a favor arrastrado de períodos anteriores (>= 0) */
  carryoverIn: number
  /** Balance neto del período considerando arrastre (> 0 = saldo a favor, < 0 = a pagar) */
  netBalance: number
  /** Monto neto a pagar en este período (>= 0) */
  amountDue: number
  /** Saldo a favor remanente al cierre de este período que se arrastra al siguiente (>= 0) */
  creditCarryoverOut: number
}

export interface CardStatementPeriodResult {
  byCurrency: Record<string, CardCurrencyStatementDetail>
  /** True si hay al menos un reintegro, pago, ajuste o saldo a favor arrastrado en el período */
  hasCreditsOrPayments: boolean
  /** True si queda algún saldo a favor positivo al cierre del período */
  hasCreditBalance: boolean
  /** True si existe saldo a favor arrastrado de períodos anteriores */
  hasCarryoverIn: boolean
  /** True si hubo consumos y quedaron totalmente cubiertos (por pagos, reintegros o arrastre) */
  isFullyCovered: boolean
  /** True si hubo consumos cubiertos exclusivamente por reintegros/arrastre (sin pagos registrados) */
  isCoveredByCredits: boolean
}

export interface CardPeriodSummary {
  account: CardAccountWithInstitution
  institutionName: string
  brand: CardBrand | null
  closingInfo: ClosingInfo | null
  /** Saldo contable actual (negativo = deuda) para operar con RegisterCardPaymentModal */
  currentBalance: number
  /** Gastos (OUTCOME) del período seleccionado agrupados por moneda original */
  periodSpendByCurrency: Record<string, number>
  /** Reintegros (INCOME) y ajustes positivos del período agrupados por moneda */
  periodCreditsByCurrency: Record<string, number>
  /** Saldo a favor arrastrado de períodos anteriores por moneda */
  carryoverInByCurrency: Record<string, number>
  /** Pagos registrados (TRANSFER entrantes) del período seleccionado agrupados por moneda */
  periodPaymentsByCurrency: Record<string, number>
  /** Saldo neto del resumen del período por moneda (considerando arrastre: > 0 a favor, < 0 a pagar) */
  periodBalanceByCurrency: Record<string, number>
  /** Monto neto a pagar por moneda en el período (>= 0) */
  periodDueByCurrency: Record<string, number>
  /** Saldo a favor remanente por moneda al cierre del período (>= 0) */
  periodCreditBalanceByCurrency: Record<string, number>
  /** Detalle completo por moneda y flags de estado del resumen */
  statement: CardStatementPeriodResult
  /** Gasto del período consolidado en displayCurrency */
  periodSpendInDisplay: number
  /** Pagos del período consolidados en displayCurrency */
  periodPaymentsInDisplay: number
  /** Si el resumen del período cuenta con pagos registrados que cubren sus consumos */
  isStatementPaid: boolean
  /** Si el resumen del período quedó cubierto por reintegros o saldo a favor arrastrado */
  isStatementCoveredByCredits: boolean
  /** Porción de gasto propio (Personal) en el período en displayCurrency */
  periodPersonalInDisplay: number
  /** Porción de gasto de terceros (extensiones / compartidos) en el período en displayCurrency */
  periodThirdPartyInDisplay: number
  /** Cuotas y consumos diferidos en períodos posteriores al seleccionado, por moneda original */
  futureCommittedByCurrency: Record<string, number>
  /** Compromisos futuros consolidados en displayCurrency */
  futureCommittedInDisplay: number
  /** Compromisos totales (deuda actual + cuotas futuras) expresados en la moneda nativa de la tarjeta */
  totalCommittedInNative: number
  creditLimit: number
  availableCredit: number
  utilizationPct: number
  utilizationLevel: 'optimal' | 'moderate' | 'high'
  totalPeriodItems: number
  verifiedPeriodItems: number
  verificationPct: number
  activeInstallmentPlansCount: number
}

export interface RunoffMonthBucket {
  period: string
  label: string
  shortLabel: string
  totalInDisplay: number
  personalInDisplay: number
  thirdPartyInDisplay: number
  byCurrency: Record<string, number>
  byCard: Record<string, number>
  endingPlansCount: number
  freedMonthlyInDisplay: number
  freedByCurrency: Record<string, number>
}

export interface ActiveInstallmentPlan {
  planId: string
  accountId: string
  cardName: string
  institutionName: string
  brand: CardBrand | null
  description: string
  categoryName: string | null
  personId: string | null
  personName: string
  isThirdParty: boolean
  purchaseDate: string
  currentInstallment: number
  totalInstallments: number
  remainingInstallments: number
  installmentAmount: number
  currency: string
  installmentInDisplay: number
  remainingAmount: number
  remainingInDisplay: number
  endPeriod: string
  endPeriodLabel: string
}

export interface CardCategoryBreakdownItem {
  categoryId: string
  categoryName: string
  amountInDisplay: number
  byCurrency: Record<string, number>
  percentage: number
  count: number
}

export interface CardPersonBreakdownItem {
  personId: string
  personName: string
  isPersonal: boolean
  periodInDisplay: number
  periodByCurrency: Record<string, number>
  futureInDisplay: number
  futureByCurrency: Record<string, number>
  itemsCount: number
}

export type CurrencyConverter = (amount: number, fromCurrency: string, toCurrency: string) => number

/**
 * Detecta la red/sello de la tarjeta a partir del nombre del producto.
 * Soporta VISA, AMEX (American Express), MASTERCARD (Master Card) y MAESTRO.
 */
export function detectCardBrand(accountName: string): CardBrand | null {
  if (!accountName) return null
  const normalized = accountName.trim().toLowerCase()

  if (/\b(amex|american\s+express)\b/i.test(normalized)) {
    return 'AMEX'
  }
  if (/\b(master\s*card|mastercard)\b/i.test(normalized)) {
    return 'MASTERCARD'
  }
  if (/\bmaestro\b/i.test(normalized)) {
    return 'MAESTRO'
  }
  if (/\bvisa\b/i.test(normalized)) {
    return 'VISA'
  }
  return null
}

/**
 * Calcula la próxima fecha de cierre y los días restantes a partir del closing_day (1..31).
 */
export function computeClosingInfo(
  closingDay: number | null | undefined,
  todayStr: string
): ClosingInfo | null {
  if (!closingDay || closingDay < 1 || closingDay > 31) return null
  const [y, m, d] = todayStr.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return null

  const daysInCurrentMonth = new Date(y, m, 0).getDate()
  const effectiveCurrentDay = Math.min(closingDay, daysInCurrentMonth)

  let targetYear = y
  let targetMonth = m
  let targetDay = effectiveCurrentDay

  if (d > effectiveCurrentDay) {
    if (m === 12) {
      targetYear = y + 1
      targetMonth = 1
    } else {
      targetMonth = m + 1
    }
    const daysInNextMonth = new Date(targetYear, targetMonth, 0).getDate()
    targetDay = Math.min(closingDay, daysInNextMonth)
  }

  const nextClosingDate = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`
  const todayUtc = Date.UTC(y, m - 1, d)
  const targetUtc = Date.UTC(targetYear, targetMonth - 1, targetDay)
  const daysUntilClosing = Math.max(0, Math.round((targetUtc - todayUtc) / (1000 * 60 * 60 * 24)))

  let label = `Cierra el día ${closingDay}`
  if (daysUntilClosing === 0) {
    label = `Cierra hoy (día ${closingDay})`
  } else if (daysUntilClosing === 1) {
    label = `Cierra mañana (día ${closingDay})`
  } else if (daysUntilClosing <= 7) {
    label = `Cierra en ${daysUntilClosing} días (día ${closingDay})`
  } else {
    label = `Día ${closingDay} · faltan ${daysUntilClosing}d`
  }

  return {
    closingDay,
    nextClosingDate,
    daysUntilClosing,
    label
  }
}

export function isThirdPartyTransaction(
  tx: MasterTransaction,
  peopleById: Map<string, Person>
): boolean {
  if (!tx.person_id) return false
  const person = peopleById.get(tx.person_id)
  if (!person) return false
  return person.name.trim().toLowerCase() !== 'personal'
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * Calcula el estado neto por moneda de una tarjeta de crédito para un período contable,
 * arrastrando automáticamente cualquier saldo a favor positivo (> 0) de períodos anteriores
 * dentro de la misma moneda (sin generar asientos duplicados en el ledger).
 */
export function computeCardStatementBalancesByPeriod({
  accountId,
  nativeCurrency,
  transactions,
  selectedPeriod
}: {
  accountId: string
  nativeCurrency: string
  transactions: MasterTransaction[]
  selectedPeriod: string
}): CardStatementPeriodResult {
  const cardTxs = transactions.filter((t) => t.account_id === accountId)

  const periodSet = new Set<string>([selectedPeriod])
  const currencySet = new Set<string>([nativeCurrency])

  type Bucket = {
    spend: number
    credits: number
    payments: number
    otherDebits: number
  }

  const bucketsByPeriod = new Map<string, Map<string, Bucket>>()

  const getBucket = (period: string, curr: string): Bucket => {
    let currMap = bucketsByPeriod.get(period)
    if (!currMap) {
      currMap = new Map<string, Bucket>()
      bucketsByPeriod.set(period, currMap)
    }
    let bucket = currMap.get(curr)
    if (!bucket) {
      bucket = { spend: 0, credits: 0, payments: 0, otherDebits: 0 }
      currMap.set(curr, bucket)
    }
    return bucket
  }

  for (const t of cardTxs) {
    const effectivePeriod = (t.accounting_period || t.date.slice(0, 7)).slice(0, 7)
    if (effectivePeriod > selectedPeriod) continue

    periodSet.add(effectivePeriod)
    const txCurr =
      t.type === 'ADJUSTMENT'
        ? t.currency_account || nativeCurrency
        : t.currency_original || nativeCurrency
    currencySet.add(txCurr)

    const origAbs = Math.abs(Number(t.amount_original ?? t.amount_account) || 0)
    const accNum = Number(t.amount_account) || 0
    const accAbs = Math.abs(accNum)
    const bucket = getBucket(effectivePeriod, txCurr)

    if (t.type === 'OUTCOME') {
      bucket.spend = round2(bucket.spend + origAbs)
    } else if (t.type === 'INCOME') {
      bucket.credits = round2(bucket.credits + origAbs)
    } else if (t.type === 'TRANSFER') {
      if (accNum > 0) {
        bucket.payments = round2(bucket.payments + origAbs)
      } else if (accNum < 0) {
        bucket.otherDebits = round2(bucket.otherDebits + origAbs)
      }
    } else if (t.type === 'ADJUSTMENT') {
      if (accNum > 0) {
        bucket.credits = round2(bucket.credits + accAbs)
      } else if (accNum < 0) {
        bucket.otherDebits = round2(bucket.otherDebits + accAbs)
      }
    }
  }

  const sortedPeriods = Array.from(periodSet).sort()
  const runningCarryover: Record<string, number> = {}
  const byCurrency: Record<string, CardCurrencyStatementDetail> = {}

  for (const p of sortedPeriods) {
    const currMap = bucketsByPeriod.get(p)
    for (const curr of currencySet) {
      const b = currMap?.get(curr) ?? { spend: 0, credits: 0, payments: 0, otherDebits: 0 }
      const carryoverIn = round2(runningCarryover[curr] ?? 0)
      const debits = round2(b.spend + b.otherDebits)
      const netBalance = round2(carryoverIn + b.credits + b.payments - debits)
      const amountDue = netBalance < -0.005 ? round2(Math.abs(netBalance)) : 0
      const creditCarryoverOut = netBalance > 0.005 ? round2(netBalance) : 0

      runningCarryover[curr] = creditCarryoverOut

      if (p === selectedPeriod) {
        byCurrency[curr] = {
          currency: curr,
          spend: b.spend,
          credits: b.credits,
          payments: b.payments,
          carryoverIn,
          netBalance: Math.abs(netBalance) < 0.005 ? 0 : netBalance,
          amountDue,
          creditCarryoverOut
        }
      }
    }
  }

  const details = Object.values(byCurrency)
  const hasCreditsOrPayments = details.some(
    (d) => d.credits > 0 || d.payments > 0 || d.carryoverIn > 0
  )
  const hasCreditBalance = details.some((d) => d.creditCarryoverOut > 0)
  const hasCarryoverIn = details.some((d) => d.carryoverIn > 0)
  const hasAnySpend = details.some((d) => d.spend > 0)
  const hasAnyPayment = details.some((d) => d.payments > 0)
  const allDueCovered = details.every((d) => d.amountDue <= 0.01)
  const isFullyCovered = hasAnySpend && allDueCovered
  const isCoveredByCredits = isFullyCovered && !hasAnyPayment

  return {
    byCurrency,
    hasCreditsOrPayments,
    hasCreditBalance,
    hasCarryoverIn,
    isFullyCovered,
    isCoveredByCredits
  }
}

/**
 * Calcula las métricas completas de una tarjeta de crédito para un período contable dado.
 */
export function computeCardPeriodSummary({
  account,
  transactions,
  period,
  todayStr,
  displayCurrency,
  peopleById,
  convert
}: {
  account: CardAccountWithInstitution
  transactions: MasterTransaction[]
  period: string
  todayStr: string
  displayCurrency: string
  peopleById: Map<string, Person>
  convert: CurrencyConverter
}): CardPeriodSummary {
  const currentPeriod = todayStr.slice(0, 7)
  const institutionName = account.institutions?.name || 'Institución'
  const brand = detectCardBrand(account.name)
  const closingInfo = computeClosingInfo(account.closing_day, todayStr)

  const statement = computeCardStatementBalancesByPeriod({
    accountId: account.id,
    nativeCurrency: account.currency_native,
    transactions,
    selectedPeriod: period
  })

  let currentBalance = 0
  let pendingAmountInNative = 0

  const periodSpendByCurrency: Record<string, number> = {}
  const periodCreditsByCurrency: Record<string, number> = {}
  const carryoverInByCurrency: Record<string, number> = {}
  const periodPaymentsByCurrency: Record<string, number> = {}
  const periodBalanceByCurrency: Record<string, number> = {
    [account.currency_native]: 0
  }
  const periodDueByCurrency: Record<string, number> = {}
  const periodCreditBalanceByCurrency: Record<string, number> = {}
  const futureCommittedByCurrency: Record<string, number> = {}

  for (const [curr, detail] of Object.entries(statement.byCurrency)) {
    if (detail.spend > 0) periodSpendByCurrency[curr] = detail.spend
    if (detail.credits > 0) periodCreditsByCurrency[curr] = detail.credits
    if (detail.carryoverIn > 0) carryoverInByCurrency[curr] = detail.carryoverIn
    if (detail.payments > 0) periodPaymentsByCurrency[curr] = detail.payments
    periodBalanceByCurrency[curr] = detail.netBalance
    if (detail.amountDue > 0) periodDueByCurrency[curr] = detail.amountDue
    if (detail.creditCarryoverOut > 0) periodCreditBalanceByCurrency[curr] = detail.creditCarryoverOut
  }

  let periodSpendInDisplay = 0
  let periodPaymentsInDisplay = 0
  let periodPersonalInDisplay = 0
  let periodThirdPartyInDisplay = 0
  let futureCommittedInDisplay = 0

  let totalPeriodItems = 0
  let verifiedPeriodItems = 0
  const activePlanKeys = new Set<string>()

  const cardTxs = transactions.filter((t) => t.account_id === account.id)

  for (const t of cardTxs) {
    const effectivePeriod = (t.accounting_period || t.date.slice(0, 7)).slice(0, 7)
    const isFutureForToday = effectivePeriod > currentPeriod
    const origCurr = t.currency_original || account.currency_native
    const origAbs = Math.abs(Number(t.amount_original ?? t.amount_account) || 0)
    const accAbs = Math.abs(Number(t.amount_account) || 0)

    // 1. Saldo nominal actual y deuda diferida para el límite de crédito de la tarjeta
    if (!isFutureForToday && t.status === 'COMPLETED' && t.date <= todayStr) {
      let delta = Number(t.amount_account)
      if (t.type === 'OUTCOME') delta = -accAbs
      else if (t.type === 'INCOME') delta = accAbs
      currentBalance += delta
    } else if (t.status === 'PENDING' || isFutureForToday) {
      let delta = Number(t.amount_account)
      if (t.type === 'OUTCOME') delta = accAbs
      else if (t.type === 'INCOME') delta = -accAbs
      else delta = delta < 0 ? Math.abs(delta) : 0
      pendingAmountInNative += delta
    }

    // 2. Análisis del período seleccionado (resumen mensual)
    if (effectivePeriod === period) {
      if (t.type === 'OUTCOME') {
        const displayVal = convert(origAbs, origCurr, displayCurrency)
        periodSpendInDisplay += displayVal
        if (isThirdPartyTransaction(t, peopleById)) {
          periodThirdPartyInDisplay += displayVal
        } else {
          periodPersonalInDisplay += displayVal
        }

        totalPeriodItems += 1
        if (t.is_verified) {
          verifiedPeriodItems += 1
        }
        if ((t.installment_total ?? 1) > 1) {
          activePlanKeys.add(t.parent_transaction_id || t.id)
        }
      } else if (t.type === 'TRANSFER') {
        const amt = Number(t.amount_account)
        if (amt > 0) {
          periodPaymentsInDisplay += convert(origAbs, origCurr, displayCurrency)
        }
      }
    }

    // 3. Compromisos diferidos posteriores al período seleccionado (solo consumos OUTCOME)
    if (effectivePeriod > period && t.type === 'OUTCOME') {
      futureCommittedByCurrency[origCurr] = round2(
        (futureCommittedByCurrency[origCurr] || 0) + origAbs
      )
      futureCommittedInDisplay += convert(origAbs, origCurr, displayCurrency)
      if ((t.installment_total ?? 1) > 1) {
        activePlanKeys.add(t.parent_transaction_id || t.id)
      }
    }
  }

  currentBalance = round2(currentBalance)
  pendingAmountInNative = round2(Math.max(0, pendingAmountInNative))
  periodSpendInDisplay = round2(periodSpendInDisplay)
  periodPaymentsInDisplay = round2(periodPaymentsInDisplay)
  periodPersonalInDisplay = round2(periodPersonalInDisplay)
  periodThirdPartyInDisplay = round2(periodThirdPartyInDisplay)
  futureCommittedInDisplay = round2(futureCommittedInDisplay)

  const isStatementPaid =
    statement.isFullyCovered && periodPaymentsInDisplay > 0
  const isStatementCoveredByCredits = statement.isCoveredByCredits

  const creditLimit = Number(account.credit_limit) || 0
  const usedCredit = currentBalance < 0 ? Math.abs(currentBalance) : 0
  const totalCommittedInNative = round2(usedCredit + pendingAmountInNative)
  const availableCredit = creditLimit > 0 ? round2(Math.max(0, creditLimit - totalCommittedInNative)) : 0
  const utilizationPct =
    creditLimit > 0 ? Math.min(100, Math.round((totalCommittedInNative / creditLimit) * 100)) : 0

  let utilizationLevel: 'optimal' | 'moderate' | 'high' = 'optimal'
  if (utilizationPct > 75) utilizationLevel = 'high'
  else if (utilizationPct >= 30) utilizationLevel = 'moderate'

  const verificationPct =
    totalPeriodItems > 0 ? Math.round((verifiedPeriodItems / totalPeriodItems) * 100) : 100

  return {
    account,
    institutionName,
    brand,
    closingInfo,
    currentBalance,
    periodSpendByCurrency,
    periodCreditsByCurrency,
    carryoverInByCurrency,
    periodPaymentsByCurrency,
    periodBalanceByCurrency,
    periodDueByCurrency,
    periodCreditBalanceByCurrency,
    statement,
    periodSpendInDisplay,
    periodPaymentsInDisplay,
    isStatementPaid,
    isStatementCoveredByCredits,
    periodPersonalInDisplay,
    periodThirdPartyInDisplay,
    futureCommittedByCurrency,
    futureCommittedInDisplay,
    totalCommittedInNative,
    creditLimit,
    availableCredit,
    utilizationPct,
    utilizationLevel,
    totalPeriodItems,
    verifiedPeriodItems,
    verificationPct,
    activeInstallmentPlansCount: activePlanKeys.size
  }
}

/**
 * Construye la curva de proyección y liberación de cuotas (run-off) para los próximos N meses contables.
 */
export function computeInstallmentsRunoff({
  cards,
  transactions,
  startPeriod,
  monthsCount = 6,
  displayCurrency,
  peopleById,
  convert
}: {
  cards: CardAccountWithInstitution[]
  transactions: MasterTransaction[]
  startPeriod: string
  monthsCount?: number
  displayCurrency: string
  peopleById: Map<string, Person>
  convert: CurrencyConverter
}): RunoffMonthBucket[] {
  const cardIds = new Set(cards.map((c) => c.id))
  const buckets: RunoffMonthBucket[] = []
  const bucketMap = new Map<string, RunoffMonthBucket>()

  for (let i = 0; i < monthsCount; i++) {
    const p = calculateAccountingPeriod(startPeriod, i)
    const fullLabel = formatAccountingPeriodLabel(p)
    const [monthWord, yearStr] = fullLabel.split(' ')
    const shortLabel = `${(monthWord || p).slice(0, 3)} ${yearStr ? yearStr.slice(2) : ''}`.trim()

    const bucket: RunoffMonthBucket = {
      period: p,
      label: fullLabel,
      shortLabel,
      totalInDisplay: 0,
      personalInDisplay: 0,
      thirdPartyInDisplay: 0,
      byCurrency: {},
      byCard: {},
      endingPlansCount: 0,
      freedMonthlyInDisplay: 0,
      freedByCurrency: {}
    }
    buckets.push(bucket)
    bucketMap.set(p, bucket)
  }

  for (const t of transactions) {
    if (!cardIds.has(t.account_id)) continue
    if (t.type !== 'OUTCOME') continue

    const effectivePeriod = (t.accounting_period || t.date.slice(0, 7)).slice(0, 7)
    const bucket = bucketMap.get(effectivePeriod)
    if (!bucket) continue

    const origCurr = t.currency_original || t.currency_account
    const origAbs = Math.abs(Number(t.amount_original ?? t.amount_account) || 0)
    const displayVal = convert(origAbs, origCurr, displayCurrency)

    bucket.totalInDisplay = round2(bucket.totalInDisplay + displayVal)
    if (isThirdPartyTransaction(t, peopleById)) {
      bucket.thirdPartyInDisplay = round2(bucket.thirdPartyInDisplay + displayVal)
    } else {
      bucket.personalInDisplay = round2(bucket.personalInDisplay + displayVal)
    }

    bucket.byCurrency[origCurr] = round2((bucket.byCurrency[origCurr] || 0) + origAbs)
    bucket.byCard[t.account_id] = round2((bucket.byCard[t.account_id] || 0) + displayVal)

    // Si es la última cuota de un plan de cuotas (ej. 6 de 6), este mes se libera ese compromiso mensual
    const totalInst = t.installment_total ?? 1
    const currInst = t.installment_current ?? 1
    if (totalInst > 1 && currInst === totalInst) {
      bucket.endingPlansCount += 1
      bucket.freedMonthlyInDisplay = round2(bucket.freedMonthlyInDisplay + displayVal)
      bucket.freedByCurrency[origCurr] = round2((bucket.freedByCurrency[origCurr] || 0) + origAbs)
    }
  }

  return buckets
}

/**
 * Extrae el listado maestro de planes de compras en cuotas vigentes en o después del período seleccionado.
 */
export function extractActiveInstallmentPlans({
  cards,
  transactions,
  selectedPeriod,
  displayCurrency,
  categoriesById,
  peopleById,
  convert
}: {
  cards: CardAccountWithInstitution[]
  transactions: MasterTransaction[]
  selectedPeriod: string
  displayCurrency: string
  categoriesById: Map<string, Category>
  peopleById: Map<string, Person>
  convert: CurrencyConverter
}): ActiveInstallmentPlan[] {
  const cardById = new Map(cards.map((c) => [c.id, c]))
  const grouped = new Map<string, MasterTransaction[]>()

  for (const t of transactions) {
    if (!cardById.has(t.account_id)) continue
    if (t.type !== 'OUTCOME') continue
    if ((t.installment_total ?? 1) <= 1) continue

    const key = t.parent_transaction_id || t.id
    const list = grouped.get(key) ?? []
    list.push(t)
    grouped.set(key, list)
  }

  const plans: ActiveInstallmentPlan[] = []

  for (const [planId, rows] of grouped.entries()) {
    rows.sort((a, b) => (a.installment_current ?? 1) - (b.installment_current ?? 1))

    // Cuotas desde el período seleccionado en adelante
    const activeRows = rows.filter((r) => {
      const p = (r.accounting_period || r.date.slice(0, 7)).slice(0, 7)
      return p >= selectedPeriod
    })

    if (activeRows.length === 0) continue

    const currentRow =
      activeRows.find((r) => (r.accounting_period || r.date.slice(0, 7)).slice(0, 7) === selectedPeriod) ||
      activeRows[0]
    const firstRow = rows[0]
    const lastRow = rows[rows.length - 1]
    const card = cardById.get(currentRow.account_id)
    if (!card) continue

    const origCurr = currentRow.currency_original || card.currency_native
    const installmentAmount = round2(
      Math.abs(Number(currentRow.amount_original ?? currentRow.amount_account) || 0)
    )
    const remainingAmount = round2(
      activeRows.reduce(
        (acc, r) => acc + Math.abs(Number(r.amount_original ?? r.amount_account) || 0),
        0
      )
    )

    const person = currentRow.person_id ? peopleById.get(currentRow.person_id) : undefined
    const personName = person?.name || 'Personal'
    const isThirdParty = isThirdPartyTransaction(currentRow, peopleById)
    const categoryName = currentRow.category_id
      ? categoriesById.get(currentRow.category_id)?.name ?? null
      : null
    const endPeriod = (lastRow.accounting_period || lastRow.date.slice(0, 7)).slice(0, 7)

    plans.push({
      planId,
      accountId: card.id,
      cardName: card.name,
      institutionName: card.institutions?.name || 'Institución',
      brand: detectCardBrand(card.name),
      description: currentRow.notes || firstRow.notes || 'Compra en cuotas',
      categoryName,
      personId: currentRow.person_id,
      personName,
      isThirdParty,
      purchaseDate: firstRow.date,
      currentInstallment: currentRow.installment_current ?? 1,
      totalInstallments: currentRow.installment_total ?? 1,
      remainingInstallments: activeRows.length,
      installmentAmount,
      currency: origCurr,
      installmentInDisplay: round2(convert(installmentAmount, origCurr, displayCurrency)),
      remainingAmount,
      remainingInDisplay: round2(convert(remainingAmount, origCurr, displayCurrency)),
      endPeriod,
      endPeriodLabel: formatAccountingPeriodLabel(endPeriod)
    })
  }

  return plans.sort((a, b) => b.remainingInDisplay - a.remainingInDisplay)
}

/**
 * Calcula la distribución de gastos de tarjeta por categoría y por persona en el período seleccionado.
 * Excluye estrictamente TRANSFER y ADJUSTMENT (solo analiza consumos OUTCOME).
 */
export function computeCardBreakdowns({
  cards,
  transactions,
  selectedPeriod,
  selectedCardId,
  displayCurrency,
  categoriesById,
  peopleById,
  convert
}: {
  cards: CardAccountWithInstitution[]
  transactions: MasterTransaction[]
  selectedPeriod: string
  selectedCardId?: string | 'ALL'
  displayCurrency: string
  categoriesById: Map<string, Category>
  peopleById: Map<string, Person>
  convert: CurrencyConverter
}): {
  categories: CardCategoryBreakdownItem[]
  people: CardPersonBreakdownItem[]
} {
  const validCardIds = new Set(
    cards
      .filter((c) => !selectedCardId || selectedCardId === 'ALL' || c.id === selectedCardId)
      .map((c) => c.id)
  )

  const catMap = new Map<string, CardCategoryBreakdownItem>()
  const personMap = new Map<string, CardPersonBreakdownItem>()
  let totalCategoryDisplay = 0

  for (const t of transactions) {
    if (!validCardIds.has(t.account_id)) continue
    if (t.type !== 'OUTCOME') continue

    const effectivePeriod = (t.accounting_period || t.date.slice(0, 7)).slice(0, 7)
    const origCurr = t.currency_original || t.currency_account
    const origAbs = Math.abs(Number(t.amount_original ?? t.amount_account) || 0)
    const displayVal = convert(origAbs, origCurr, displayCurrency)

    const person = t.person_id ? peopleById.get(t.person_id) : undefined
    const personKey = person ? person.id : 'personal'
    const personName = person ? person.name : 'Personal'
    const isPersonal = !isThirdPartyTransaction(t, peopleById)

    // Gastos del período seleccionado
    if (effectivePeriod === selectedPeriod) {
      const catId = t.category_id || 'uncategorized'
      const catName = t.category_id
        ? categoriesById.get(t.category_id)?.name || 'Sin categoría'
        : 'Sin categoría'

      const existingCat = catMap.get(catId) ?? {
        categoryId: catId,
        categoryName: catName,
        amountInDisplay: 0,
        byCurrency: {},
        percentage: 0,
        count: 0
      }
      existingCat.amountInDisplay = round2(existingCat.amountInDisplay + displayVal)
      existingCat.byCurrency[origCurr] = round2((existingCat.byCurrency[origCurr] || 0) + origAbs)
      existingCat.count += 1
      catMap.set(catId, existingCat)
      totalCategoryDisplay += displayVal

      const existingPerson = personMap.get(personKey) ?? {
        personId: personKey,
        personName,
        isPersonal,
        periodInDisplay: 0,
        periodByCurrency: {},
        futureInDisplay: 0,
        futureByCurrency: {},
        itemsCount: 0
      }
      existingPerson.periodInDisplay = round2(existingPerson.periodInDisplay + displayVal)
      existingPerson.periodByCurrency[origCurr] = round2(
        (existingPerson.periodByCurrency[origCurr] || 0) + origAbs
      )
      existingPerson.itemsCount += 1
      personMap.set(personKey, existingPerson)
    } else if (effectivePeriod > selectedPeriod) {
      const existingPerson = personMap.get(personKey) ?? {
        personId: personKey,
        personName,
        isPersonal,
        periodInDisplay: 0,
        periodByCurrency: {},
        futureInDisplay: 0,
        futureByCurrency: {},
        itemsCount: 0
      }
      existingPerson.futureInDisplay = round2(existingPerson.futureInDisplay + displayVal)
      existingPerson.futureByCurrency[origCurr] = round2(
        (existingPerson.futureByCurrency[origCurr] || 0) + origAbs
      )
      personMap.set(personKey, existingPerson)
    }
  }

  const categories = Array.from(catMap.values())
    .map((item) => ({
      ...item,
      percentage:
        totalCategoryDisplay > 0 ? Math.round((item.amountInDisplay / totalCategoryDisplay) * 100) : 0
    }))
    .sort((a, b) => b.amountInDisplay - a.amountInDisplay)

  const people = Array.from(personMap.values()).sort(
    (a, b) => b.periodInDisplay + b.futureInDisplay - (a.periodInDisplay + a.futureInDisplay)
  )

  return { categories, people }
}
