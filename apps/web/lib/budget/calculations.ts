import type {
  ActiveCurrency,
  BudgetEstimate,
  BudgetRecurrence,
  LoanWithInstallments,
  MasterTransaction,
  Person
} from '@/lib/types'

export const BUDGET_RECURRENCE_VALUES: BudgetRecurrence[] = [
  'WEEKLY',
  'BIWEEKLY',
  'MONTHLY',
  'ANNUAL'
]

export const RECURRENCE_LABELS: Record<BudgetRecurrence, string> = {
  WEEKLY: 'Semanal',
  BIWEEKLY: 'Quincenal',
  MONTHLY: 'Mensual',
  ANNUAL: 'Anual'
}

export const RECURRENCE_UNIT_LABELS: Record<BudgetRecurrence, string> = {
  WEEKLY: 'por semana',
  BIWEEKLY: 'por quincena',
  MONTHLY: 'por mes',
  ANNUAL: 'por año'
}

export type DueStatus =
  | 'covered'
  | 'overdue'
  | 'due_today'
  | 'upcoming'
  | 'no_due_date'
  | 'not_in_period'

export interface EstimatePeriodSchedule {
  recurrence: BudgetRecurrence
  occurrences: string[]
  count: number
  isInPeriod: boolean
  nextUpcomingDate: string | null
}

export interface EnrichedBudgetEstimate extends BudgetEstimate {
  recurrence: BudgetRecurrence
  occurrencesInPeriod: string[]
  occurrenceCount: number
  monthlyEstimatedAmount: number
  isInPeriod: boolean
  nextDueDate: string | null
  realAmountInEstimateCurrency: number
  realAmountInDisplayCurrency: number
  estimatedAmountInDisplayCurrency: number
  coveragePct: number
  isCovered: boolean
  dueStatus: DueStatus
  daysUntilDue: number | null
}

export interface MonthlyCommitmentItem {
  id: string
  kind: 'CARD_INSTALLMENT' | 'LOAN_INSTALLMENT'
  title: string
  subtitle: string
  amount: number
  currency: string
  amountInDisplayCurrency: number
  installmentCurrent: number
  installmentTotal: number
  dueDateOrPeriod: string
  status: 'COMPLETED' | 'PENDING'
  targetHref: string
}

export interface BudgetMonthSummary {
  period: string // YYYY-MM
  displayCurrency: string
  totalExpenseEstimatedDisplay: number
  totalExpenseRealDisplay: number
  expenseCoveragePct: number
  totalIncomeEstimatedDisplay: number
  totalIncomeRealDisplay: number
  incomeCoveragePct: number
  totalCommitmentsDisplay: number
  projectedSavingsDisplay: number
  expenseEstimates: EnrichedBudgetEstimate[]
  incomeEstimates: EnrichedBudgetEstimate[]
  commitments: MonthlyCommitmentItem[]
}

/**
 * Parsea de forma segura un string ISO YYYY-MM-DD a una fecha local sin desfasaje de zona horaria.
 */
export function parseLocalDate(isoDate: string | null | undefined): Date | null {
  if (!isoDate || typeof isoDate !== 'string') return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const d = new Date(year, month - 1, day)
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null
  }
  return d
}

/**
 * Formatea una fecha local como YYYY-MM-DD.
 */
export function formatLocalDateISO(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`
}

/**
 * Formatea una fecha YYYY-MM-DD como DD/MM o DD/MM/YYYY para mostrar en la UI.
 */
export function formatShortDate(
  isoDate: string | null | undefined,
  includeYear = false
): string {
  const d = parseLocalDate(isoDate)
  if (!d) return ''
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return includeYear ? `${dd}/${mm}/${d.getFullYear()}` : `${dd}/${mm}`
}

function diffCalendarDays(targetIso: string, baseIso: string): number {
  const t = parseLocalDate(targetIso)
  const b = parseLocalDate(baseIso)
  if (!t || !b) return 0
  const utcT = Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
  return Math.round((utcT - utcB) / 86400000)
}

export function normalizeRecurrence(value: unknown): BudgetRecurrence {
  if (
    value === 'WEEKLY' ||
    value === 'BIWEEKLY' ||
    value === 'MONTHLY' ||
    value === 'ANNUAL'
  ) {
    return value
  }
  return 'MONTHLY'
}

/**
 * Calcula las ocurrencias de una estimación dentro de un mes contable (YYYY-MM)
 * a partir de su `due_date` (con fallback a `due_day` legacy) y su `recurrence`.
 */
export function getEstimateScheduleForPeriod(
  est: Pick<BudgetEstimate, 'due_date' | 'due_day' | 'recurrence'>,
  period: string
): EstimatePeriodSchedule {
  const recurrence = normalizeRecurrence(est.recurrence)
  const [year, month] = period.split('-').map(Number)
  if (!year || !month || month < 1 || month > 12) {
    return {
      recurrence,
      occurrences: [],
      count: 0,
      isInPeriod: false,
      nextUpcomingDate: est.due_date ?? null
    }
  }

  const daysInMonth = new Date(year, month, 0).getDate()
  const anchor = parseLocalDate(est.due_date)

  // Compatibilidad retroactiva: registros sin due_date
  if (!anchor) {
    if (est.due_day && est.due_day >= 1 && est.due_day <= 31) {
      const clampedDay = Math.min(est.due_day, daysInMonth)
      const occ = formatLocalDateISO(new Date(year, month - 1, clampedDay))
      return {
        recurrence,
        occurrences: [occ],
        count: 1,
        isInPeriod: true,
        nextUpcomingDate: occ
      }
    }
    return {
      recurrence,
      occurrences: [],
      count: 1,
      isInPeriod: true,
      nextUpcomingDate: null
    }
  }

  const ay = anchor.getFullYear()
  const am = anchor.getMonth() + 1
  const ad = anchor.getDate()
  const anchorIso = formatLocalDateISO(anchor)
  const periodStartIso = `${year}-${String(month).padStart(2, '0')}-01`
  const periodEndIso = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`

  if (recurrence === 'MONTHLY') {
    if (ay > year || (ay === year && am > month)) {
      return {
        recurrence,
        occurrences: [],
        count: 0,
        isInPeriod: false,
        nextUpcomingDate: anchorIso
      }
    }
    const clampedDay = Math.min(ad, daysInMonth)
    const occ = formatLocalDateISO(new Date(year, month - 1, clampedDay))
    return {
      recurrence,
      occurrences: [occ],
      count: 1,
      isInPeriod: true,
      nextUpcomingDate: occ
    }
  }

  if (recurrence === 'ANNUAL') {
    if (ay > year || (ay === year && am > month)) {
      return {
        recurrence,
        occurrences: [],
        count: 0,
        isInPeriod: false,
        nextUpcomingDate: anchorIso
      }
    }
    if (am !== month) {
      const nextYear = am > month ? year : year + 1
      const daysInTargetMonth = new Date(nextYear, am, 0).getDate()
      const nextDate = formatLocalDateISO(
        new Date(nextYear, am - 1, Math.min(ad, daysInTargetMonth))
      )
      return {
        recurrence,
        occurrences: [],
        count: 0,
        isInPeriod: false,
        nextUpcomingDate: nextDate
      }
    }
    const clampedDay = Math.min(ad, daysInMonth)
    const occ = formatLocalDateISO(new Date(year, month - 1, clampedDay))
    return {
      recurrence,
      occurrences: [occ],
      count: 1,
      isInPeriod: true,
      nextUpcomingDate: occ
    }
  }

  // WEEKLY (cada 7 días) o BIWEEKLY (cada 14 días)
  const stepDays = recurrence === 'WEEKLY' ? 7 : 14
  if (anchorIso > periodEndIso) {
    return {
      recurrence,
      occurrences: [],
      count: 0,
      isInPeriod: false,
      nextUpcomingDate: anchorIso
    }
  }

  const diffFromAnchorToStart = diffCalendarDays(periodStartIso, anchorIso)
  const initialSteps =
    diffFromAnchorToStart > 0 ? Math.ceil(diffFromAnchorToStart / stepDays) : 0
  let offsetDays = initialSteps * stepDays

  const occurrences: string[] = []
  while (true) {
    const candidate = new Date(ay, am - 1, ad + offsetDays)
    const candidateIso = formatLocalDateISO(candidate)
    if (candidateIso > periodEndIso) break
    if (candidateIso >= periodStartIso) {
      occurrences.push(candidateIso)
    }
    offsetDays += stepDays
  }

  return {
    recurrence,
    occurrences,
    count: occurrences.length,
    isInPeriod: occurrences.length > 0,
    nextUpcomingDate: occurrences[0] ?? anchorIso
  }
}

/**
 * Construye un mapa de tasas de cambio contra displayCurrency a partir de active_currencies manuales
 * y una matriz opcional de tasas de mercado.
 */
export function buildCustomRatesMap(
  displayCurrency: string,
  activeCurrencies?: ActiveCurrency[] | null,
  marketRatesMatrix?: Record<string, number>
): Record<string, number> {
  const rates: Record<string, number> = { ...(marketRatesMatrix ?? {}) }
  const globalCode = displayCurrency.toUpperCase()
  rates[`${globalCode}_${globalCode}`] = 1

  if (Array.isArray(activeCurrencies)) {
    for (const c of activeCurrencies) {
      if (
        c.rate_mode === 'manual' &&
        typeof c.custom_rate_against_global === 'number' &&
        c.custom_rate_against_global > 0
      ) {
        const code = c.code.toUpperCase()
        // 1 [GLOBAL] = custom_rate_against_global [DIVISA]
        rates[`${globalCode}_${code}`] = c.custom_rate_against_global
        rates[`${code}_${globalCode}`] = Math.round((1 / c.custom_rate_against_global) * 1000000) / 1000000
      }
    }
  }

  return rates
}

/**
 * Convierte un monto entre dos monedas usando el mapa de tasas disponible.
 * Soporta cruce directo (FROM_TO), inverso (1 / TO_FROM) o triangular vía displayCurrency / USD.
 */
export function convertAmountSync(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  ratesMap: Record<string, number>,
  pivotCurrency = 'USD'
): number {
  if (!amount || amount === 0) return 0
  const from = (fromCurrency || 'USD').toUpperCase()
  const to = (toCurrency || 'USD').toUpperCase()
  if (from === to) return Math.round(amount * 100) / 100

  const directKey = `${from}_${to}`
  if (typeof ratesMap[directKey] === 'number' && ratesMap[directKey] > 0) {
    return Math.round(amount * ratesMap[directKey] * 100) / 100
  }

  const inverseKey = `${to}_${from}`
  if (typeof ratesMap[inverseKey] === 'number' && ratesMap[inverseKey] > 0) {
    return Math.round((amount / ratesMap[inverseKey]) * 100) / 100
  }

  // Cruce triangular vía pivotCurrency
  const pivot = pivotCurrency.toUpperCase()
  const fromToPivot = ratesMap[`${from}_${pivot}`] ?? (ratesMap[`${pivot}_${from}`] ? 1 / ratesMap[`${pivot}_${from}`] : null)
  const pivotToTo = ratesMap[`${pivot}_${to}`] ?? (ratesMap[`${to}_${pivot}`] ? 1 / ratesMap[`${to}_${pivot}`] : null)

  if (fromToPivot && pivotToTo) {
    return Math.round(amount * fromToPivot * pivotToTo * 100) / 100
  }

  return Math.round(amount * 100) / 100
}

/**
 * Determina si una transacción corresponde a consumo propio ("Personal" o sin persona asignada).
 */
export function isPersonalTransaction(
  tx: Pick<MasterTransaction, 'person_id'>,
  peopleById: Map<string, Person>
): boolean {
  if (!tx.person_id) return true
  const person = peopleById.get(tx.person_id)
  if (!person) return true
  return person.name.trim().toLowerCase() === 'personal'
}

/**
 * Evalúa si una transacción pertenece al período contable YYYY-MM seleccionado.
 * Prioriza `accounting_period` si está definido; de lo contrario usa los primeros 7 caracteres de `date`.
 */
export function matchesBudgetPeriod(
  tx: Pick<MasterTransaction, 'date' | 'accounting_period'>,
  period: string
): boolean {
  if (tx.accounting_period) {
    return tx.accounting_period === period
  }
  return Boolean(tx.date && tx.date.slice(0, 7) === period)
}

/**
 * Calcula el estado de vencimiento de una estimación en relación con sus ocurrencias del período
 * y la fecha de referencia.
 */
export function evaluateDueStatus(
  occurrencesInPeriod: string[],
  isCovered: boolean,
  period: string,
  isInPeriod = true,
  referenceDate = new Date(),
  fallbackNextDate: string | null = null
): { dueStatus: DueStatus; daysUntilDue: number | null; nextDueDate: string | null } {
  if (!isInPeriod) {
    return { dueStatus: 'not_in_period', daysUntilDue: null, nextDueDate: fallbackNextDate }
  }
  if (isCovered) {
    return {
      dueStatus: 'covered',
      daysUntilDue: null,
      nextDueDate: occurrencesInPeriod[0] ?? null
    }
  }
  if (occurrencesInPeriod.length === 0) {
    return { dueStatus: 'no_due_date', daysUntilDue: null, nextDueDate: null }
  }

  const todayIso = formatLocalDateISO(referenceDate)
  const currentPeriod = todayIso.slice(0, 7)

  if (period < currentPeriod) {
    const lastOcc = occurrencesInPeriod[occurrencesInPeriod.length - 1]
    return {
      dueStatus: 'overdue',
      daysUntilDue: diffCalendarDays(lastOcc, todayIso),
      nextDueDate: lastOcc
    }
  }

  if (period > currentPeriod) {
    const firstOcc = occurrencesInPeriod[0]
    return {
      dueStatus: 'upcoming',
      daysUntilDue: diffCalendarDays(firstOcc, todayIso),
      nextDueDate: firstOcc
    }
  }

  // Mismo mes que hoy: buscar la primera ocurrencia >= hoy
  const upcomingOcc = occurrencesInPeriod.find((occ) => occ >= todayIso)
  if (upcomingOcc) {
    const diff = diffCalendarDays(upcomingOcc, todayIso)
    if (diff === 0) {
      return { dueStatus: 'due_today', daysUntilDue: 0, nextDueDate: upcomingOcc }
    }
    return { dueStatus: 'upcoming', daysUntilDue: diff, nextDueDate: upcomingOcc }
  }

  // Todas las ocurrencias del mes ya pasaron y aún no está cubierto
  const lastOcc = occurrencesInPeriod[occurrencesInPeriod.length - 1]
  return {
    dueStatus: 'overdue',
    daysUntilDue: diffCalendarDays(lastOcc, todayIso),
    nextDueDate: lastOcc
  }
}

/**
 * Calcula el resumen completo del presupuesto para un mes contable (YYYY-MM).
 * Regla de negocio: NUNCA computa TRANSFER ni ADJUSTMENT como consumo o ingreso de presupuesto.
 */
export function computeBudgetMonthSummary({
  period,
  estimates,
  transactions,
  loans = [],
  people = [],
  accountsById = new Map(),
  displayCurrency,
  ratesMap = {},
  referenceDate = new Date()
}: {
  period: string
  estimates: BudgetEstimate[]
  transactions: MasterTransaction[]
  loans?: LoanWithInstallments[]
  people?: Person[]
  accountsById?: Map<string, { name: string; currency_native: string }>
  displayCurrency: string
  ratesMap?: Record<string, number>
  referenceDate?: Date
}): BudgetMonthSummary {
  const peopleById = new Map(people.map((p) => [p.id, p]))
  const activeEstimates = estimates.filter((e) => e.is_active !== false)

  // Filtrar transacciones válidas del período (solo INCOME y OUTCOME propios, nunca TRANSFER ni ADJUSTMENT)
  const periodTransactions = transactions.filter((tx) => {
    if (tx.type !== 'OUTCOME' && tx.type !== 'INCOME') return false
    if (!matchesBudgetPeriod(tx, period)) return false
    // Para el presupuesto personal, excluimos gastos realizados a nombre de terceros
    if (!isPersonalTransaction(tx, peopleById)) return false
    // Consideramos transacciones COMPLETED o cuotas del período contable actual
    if (tx.status !== 'COMPLETED' && tx.accounting_period !== period) return false
    return true
  })

  const enrichEstimate = (est: BudgetEstimate): EnrichedBudgetEstimate => {
    const isExpense = est.type === 'EXPENSE_ESTIMATE'
    const schedule = getEstimateScheduleForPeriod(est, period)
    const matchingTxs = periodTransactions.filter(
      (tx) => tx.category_id && tx.category_id === est.category_id
    )

    let realInEstCurrency = 0
    for (const tx of matchingTxs) {
      const sign = isExpense
        ? tx.type === 'OUTCOME'
          ? 1
          : -1
        : tx.type === 'INCOME'
          ? 1
          : -1

      const rawAmount =
        tx.currency_original?.toUpperCase() === est.currency.toUpperCase()
          ? Math.abs(Number(tx.amount_original))
          : tx.currency_account?.toUpperCase() === est.currency.toUpperCase()
            ? Math.abs(Number(tx.amount_account))
            : convertAmountSync(
                Math.abs(Number(tx.amount_account)),
                tx.currency_account,
                est.currency,
                ratesMap,
                displayCurrency
              )

      realInEstCurrency += sign * rawAmount
    }

    realInEstCurrency = Math.max(0, Math.round(realInEstCurrency * 100) / 100)
    const unitAmount = Number(est.estimated_amount) || 0
    const monthlyEstimatedAmount = schedule.isInPeriod
      ? Math.round(unitAmount * schedule.count * 100) / 100
      : 0

    const coveragePct =
      schedule.isInPeriod && monthlyEstimatedAmount > 0
        ? Math.min(100, Math.round((realInEstCurrency / monthlyEstimatedAmount) * 100))
        : 0
    const isCovered =
      schedule.isInPeriod &&
      monthlyEstimatedAmount > 0 &&
      realInEstCurrency >= monthlyEstimatedAmount

    const { dueStatus, daysUntilDue, nextDueDate } = evaluateDueStatus(
      schedule.occurrences,
      isCovered,
      period,
      schedule.isInPeriod,
      referenceDate,
      schedule.nextUpcomingDate
    )

    const estimatedAmountInDisplayCurrency = schedule.isInPeriod
      ? convertAmountSync(
          monthlyEstimatedAmount,
          est.currency,
          displayCurrency,
          ratesMap,
          displayCurrency
        )
      : 0
    const realAmountInDisplayCurrency = schedule.isInPeriod
      ? convertAmountSync(
          realInEstCurrency,
          est.currency,
          displayCurrency,
          ratesMap,
          displayCurrency
        )
      : 0

    return {
      ...est,
      recurrence: schedule.recurrence,
      occurrencesInPeriod: schedule.occurrences,
      occurrenceCount: schedule.count,
      monthlyEstimatedAmount,
      isInPeriod: schedule.isInPeriod,
      nextDueDate,
      realAmountInEstimateCurrency: realInEstCurrency,
      realAmountInDisplayCurrency,
      estimatedAmountInDisplayCurrency,
      coveragePct,
      isCovered,
      dueStatus,
      daysUntilDue
    }
  }

  const sortEstimates = (a: EnrichedBudgetEstimate, b: EnrichedBudgetEstimate) => {
    if (a.isInPeriod !== b.isInPeriod) return a.isInPeriod ? -1 : 1
    const dateA = a.nextDueDate ?? '9999-12-31'
    const dateB = b.nextDueDate ?? '9999-12-31'
    if (dateA !== dateB) return dateA.localeCompare(dateB)
    return a.name.localeCompare(b.name)
  }

  const expenseEstimates = activeEstimates
    .filter((e) => e.type === 'EXPENSE_ESTIMATE')
    .map(enrichEstimate)
    .sort(sortEstimates)

  const incomeEstimates = activeEstimates
    .filter((e) => e.type === 'INCOME_ESTIMATE')
    .map(enrichEstimate)
    .sort(sortEstimates)

  // Compromisos automáticos del mes:
  // 1) Cuotas de tarjeta vigentes en el período (installment_total > 1)
  const cardInstallments: MonthlyCommitmentItem[] = transactions
    .filter(
      (tx) =>
        tx.type === 'OUTCOME' &&
        tx.installment_total > 1 &&
        matchesBudgetPeriod(tx, period) &&
        isPersonalTransaction(tx, peopleById)
    )
    .map((tx) => {
      const acc = accountsById.get(tx.account_id)
      const amount = Math.abs(Number(tx.amount_account))
      return {
        id: `card-${tx.id}`,
        kind: 'CARD_INSTALLMENT' as const,
        title: tx.notes || 'Compra en cuotas',
        subtitle: acc ? `${acc.name} · Cuota ${tx.installment_current}/${tx.installment_total}` : `Cuota ${tx.installment_current}/${tx.installment_total}`,
        amount,
        currency: tx.currency_account,
        amountInDisplayCurrency: convertAmountSync(
          amount,
          tx.currency_account,
          displayCurrency,
          ratesMap,
          displayCurrency
        ),
        installmentCurrent: tx.installment_current,
        installmentTotal: tx.installment_total,
        dueDateOrPeriod: tx.date || period,
        status: tx.status,
        targetHref: '/cards'
      }
    })

  // 2) Cuotas de préstamos tomados (BORROWED) que vencen en el período seleccionado
  const loanCommitments: MonthlyCommitmentItem[] = []
  for (const loan of loans) {
    if (loan.is_active === false || loan.direction !== 'BORROWED') continue
    // Si el préstamo es intermediado para un tercero (beneficiary_person_id), no es gasto propio
    if (loan.beneficiary_person_id) continue

    for (const inst of loan.installments ?? []) {
      if (inst.due_date && inst.due_date.slice(0, 7) === period) {
        const amount = Math.abs(Number(inst.installment_amount))
        loanCommitments.push({
          id: `loan-${inst.id}`,
          kind: 'LOAN_INSTALLMENT',
          title: loan.name,
          subtitle: `Préstamo · Cuota ${inst.period}/${loan.total_installments}`,
          amount,
          currency: loan.currency,
          amountInDisplayCurrency: convertAmountSync(
            amount,
            loan.currency,
            displayCurrency,
            ratesMap,
            displayCurrency
          ),
          installmentCurrent: inst.period,
          installmentTotal: loan.total_installments,
          dueDateOrPeriod: inst.due_date,
          status: inst.paid ? 'COMPLETED' : 'PENDING',
          targetHref: `/loans/${loan.id}`
        })
      }
    }
  }

  const commitments = [...cardInstallments, ...loanCommitments]

  const totalExpenseEstimatedDisplay = Math.round(
    expenseEstimates.reduce((sum, e) => sum + e.estimatedAmountInDisplayCurrency, 0) * 100
  ) / 100

  const totalExpenseRealDisplay = Math.round(
    expenseEstimates.reduce((sum, e) => sum + e.realAmountInDisplayCurrency, 0) * 100
  ) / 100

  const expenseCoveragePct =
    totalExpenseEstimatedDisplay > 0
      ? Math.min(100, Math.round((totalExpenseRealDisplay / totalExpenseEstimatedDisplay) * 100))
      : 0

  const totalIncomeEstimatedDisplay = Math.round(
    incomeEstimates.reduce((sum, e) => sum + e.estimatedAmountInDisplayCurrency, 0) * 100
  ) / 100

  const totalIncomeRealDisplay = Math.round(
    incomeEstimates.reduce((sum, e) => sum + e.realAmountInDisplayCurrency, 0) * 100
  ) / 100

  const incomeCoveragePct =
    totalIncomeEstimatedDisplay > 0
      ? Math.min(100, Math.round((totalIncomeRealDisplay / totalIncomeEstimatedDisplay) * 100))
      : 0

  const totalCommitmentsDisplay = Math.round(
    commitments.reduce((sum, c) => sum + c.amountInDisplayCurrency, 0) * 100
  ) / 100

  const projectedSavingsDisplay = Math.round(
    (totalIncomeEstimatedDisplay - (totalExpenseEstimatedDisplay + totalCommitmentsDisplay)) * 100
  ) / 100

  return {
    period,
    displayCurrency,
    totalExpenseEstimatedDisplay,
    totalExpenseRealDisplay,
    expenseCoveragePct,
    totalIncomeEstimatedDisplay,
    totalIncomeRealDisplay,
    incomeCoveragePct,
    totalCommitmentsDisplay,
    projectedSavingsDisplay,
    expenseEstimates,
    incomeEstimates,
    commitments
  }
}
