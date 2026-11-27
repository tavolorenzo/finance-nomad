import { describe, it, expect } from 'vitest'
import {
  buildCustomRatesMap,
  convertAmountSync,
  computeBudgetMonthSummary,
  evaluateDueStatus,
  getEstimateScheduleForPeriod
} from './calculations'
import type {
  BudgetEstimate,
  LoanWithInstallments,
  MasterTransaction,
  Person
} from '@/lib/types'

describe('budget calculations', () => {
  it('buildCustomRatesMap y convertAmountSync convierten entre divisas con tasas manuales o de mercado', () => {
    const ratesMap = buildCustomRatesMap(
      'USD',
      [
        {
          code: 'UYU',
          symbol: '$U',
          name: 'Peso Uruguayo',
          rate_mode: 'manual',
          custom_rate_against_global: 40
        }
      ],
      { USD_EUR: 0.9, EUR_USD: 1.1111 }
    )

    expect(convertAmountSync(100, 'USD', 'UYU', ratesMap, 'USD')).toBe(4000)
    expect(convertAmountSync(4000, 'UYU', 'USD', ratesMap, 'USD')).toBe(100)
    expect(convertAmountSync(100, 'USD', 'EUR', ratesMap, 'USD')).toBe(90)
  })

  it('getEstimateScheduleForPeriod calcula ocurrencias para recurrencia Semanal, Quincenal, Mensual y Anual', () => {
    // Semanal desde viernes 2026-11-06 -> 4 viernes en noviembre (6, 13, 20, 27)
    const weekly = getEstimateScheduleForPeriod(
      { due_date: '2026-11-06', due_day: 6, recurrence: 'WEEKLY' },
      '2026-11'
    )
    expect(weekly.isInPeriod).toBe(true)
    expect(weekly.count).toBe(4)
    expect(weekly.occurrences).toEqual([
      '2026-11-06',
      '2026-11-13',
      '2026-11-20',
      '2026-11-27'
    ])

    // Quincenal desde 2026-11-05 -> 2 veces en noviembre (5 y 19)
    const biweekly = getEstimateScheduleForPeriod(
      { due_date: '2026-11-05', due_day: 5, recurrence: 'BIWEEKLY' },
      '2026-11'
    )
    expect(biweekly.isInPeriod).toBe(true)
    expect(biweekly.count).toBe(2)
    expect(biweekly.occurrences).toEqual(['2026-11-05', '2026-11-19'])

    // Mensual con día 31 en febrero -> ajusta al último día del mes (2027-02-28)
    const monthlyFeb = getEstimateScheduleForPeriod(
      { due_date: '2026-01-31', due_day: 31, recurrence: 'MONTHLY' },
      '2027-02'
    )
    expect(monthlyFeb.isInPeriod).toBe(true)
    expect(monthlyFeb.count).toBe(1)
    expect(monthlyFeb.occurrences).toEqual(['2027-02-28'])

    // Anual en marzo consultado en noviembre -> fuera de período, próximo vencimiento marzo 2027
    const annualOut = getEstimateScheduleForPeriod(
      { due_date: '2026-03-15', due_day: 15, recurrence: 'ANNUAL' },
      '2026-11'
    )
    expect(annualOut.isInPeriod).toBe(false)
    expect(annualOut.count).toBe(0)
    expect(annualOut.nextUpcomingDate).toBe('2027-03-15')

    // Anual en marzo consultado en marzo 2027 -> 1 ocurrencia
    const annualIn = getEstimateScheduleForPeriod(
      { due_date: '2026-03-15', due_day: 15, recurrence: 'ANNUAL' },
      '2027-03'
    )
    expect(annualIn.isInPeriod).toBe(true)
    expect(annualIn.count).toBe(1)
    expect(annualIn.occurrences).toEqual(['2027-03-15'])
  })

  it('evaluateDueStatus determina estados cubierto, hoy, vencido, próximo y fuera de período', () => {
    const refDate = new Date(2026, 10, 10) // 10 de noviembre de 2026
    expect(evaluateDueStatus(['2026-11-15'], true, '2026-11', true, refDate)).toEqual({
      dueStatus: 'covered',
      daysUntilDue: null,
      nextDueDate: '2026-11-15'
    })
    expect(evaluateDueStatus(['2026-11-10'], false, '2026-11', true, refDate)).toEqual({
      dueStatus: 'due_today',
      daysUntilDue: 0,
      nextDueDate: '2026-11-10'
    })
    expect(evaluateDueStatus(['2026-11-05'], false, '2026-11', true, refDate)).toEqual({
      dueStatus: 'overdue',
      daysUntilDue: -5,
      nextDueDate: '2026-11-05'
    })
    expect(evaluateDueStatus(['2026-11-18'], false, '2026-11', true, refDate)).toEqual({
      dueStatus: 'upcoming',
      daysUntilDue: 8,
      nextDueDate: '2026-11-18'
    })
    expect(evaluateDueStatus([], false, '2026-11', false, refDate, '2027-03-15')).toEqual({
      dueStatus: 'not_in_period',
      daysUntilDue: null,
      nextDueDate: '2027-03-15'
    })
  })

  it('computeBudgetMonthSummary cruza estimados con gastos reales, excluyendo TRANSFER, ADJUSTMENT y terceros, e integra cuotas', () => {
    const people: Person[] = [
      { id: 'p-personal', name: 'Personal', phone: null },
      { id: 'p-third', name: 'Gladys', phone: null }
    ]

    const estimates: BudgetEstimate[] = [
      {
        id: 'est-rent',
        name: 'Alquiler',
        type: 'EXPENSE_ESTIMATE',
        estimated_amount: 1000,
        currency: 'USD',
        category_id: 'cat-housing',
        due_day: 10,
        preferred_account_id: 'acc-usd',
        is_active: true
      },
      {
        id: 'est-salary',
        name: 'Sueldo Remoto',
        type: 'INCOME_ESTIMATE',
        estimated_amount: 3000,
        currency: 'USD',
        category_id: 'cat-salary',
        due_day: 5,
        preferred_account_id: 'acc-usd',
        is_active: true
      }
    ]

    const transactions: MasterTransaction[] = [
      // Gasto propio válido en Alquiler (600 USD)
      {
        id: 'tx-1',
        parent_transaction_id: null,
        date: '2026-11-05',
        type: 'OUTCOME',
        amount_original: 600,
        currency_original: 'USD',
        fee_amount: 0,
        exchange_rate: 1,
        rate_overridden: false,
        amount_account: 600,
        currency_account: 'USD',
        institution_id: 'inst-1',
        account_id: 'acc-usd',
        category_id: 'cat-housing',
        person_id: 'p-personal',
        installment_current: 1,
        installment_total: 1,
        status: 'COMPLETED',
        notes: 'Adelanto alquiler',
        settled_at: null
      },
      // Gasto de tercero en la misma categoría -> debe ignorarse
      {
        id: 'tx-2',
        parent_transaction_id: null,
        date: '2026-11-06',
        type: 'OUTCOME',
        amount_original: 400,
        currency_original: 'USD',
        fee_amount: 0,
        exchange_rate: 1,
        rate_overridden: false,
        amount_account: 400,
        currency_account: 'USD',
        institution_id: 'inst-1',
        account_id: 'acc-usd',
        category_id: 'cat-housing',
        person_id: 'p-third',
        installment_current: 1,
        installment_total: 1,
        status: 'COMPLETED',
        notes: 'Gasto Gladys',
        settled_at: null
      },
      // Transferencia o Ajuste en la misma categoría -> nunca debe computar como gasto
      {
        id: 'tx-3',
        parent_transaction_id: null,
        date: '2026-11-07',
        type: 'TRANSFER',
        amount_original: 500,
        currency_original: 'USD',
        fee_amount: 0,
        exchange_rate: 1,
        rate_overridden: false,
        amount_account: 500,
        currency_account: 'USD',
        institution_id: 'inst-1',
        account_id: 'acc-usd',
        category_id: 'cat-housing',
        person_id: null,
        installment_current: 1,
        installment_total: 1,
        status: 'COMPLETED',
        notes: 'Transferencia interna',
        settled_at: null
      },
      // Cuota de tarjeta de crédito en el período contable 2026-11
      {
        id: 'tx-card-quota',
        parent_transaction_id: 'parent-1',
        date: '2026-11-15',
        accounting_period: '2026-11',
        type: 'OUTCOME',
        amount_original: 120,
        currency_original: 'USD',
        fee_amount: 0,
        exchange_rate: 1,
        rate_overridden: false,
        amount_account: 120,
        currency_account: 'USD',
        institution_id: 'inst-1',
        account_id: 'acc-card',
        category_id: 'cat-tech',
        person_id: null,
        installment_current: 2,
        installment_total: 6,
        status: 'PENDING',
        notes: 'MacBook Pro',
        settled_at: null
      }
    ]

    const loans: LoanWithInstallments[] = [
      {
        id: 'loan-1',
        name: 'Préstamo Auto Itaú',
        principal: 5000,
        currency: 'USD',
        direction: 'BORROWED',
        tea_rate: 0.12,
        includes_vat_22: true,
        total_installments: 12,
        start_date: '2026-10-01',
        status: 'ACTIVE',
        is_active: true,
        installments: [
          {
            id: 'inst-2',
            loan_id: 'loan-1',
            period: 2,
            installment_amount: 250,
            interest: 40,
            payment: 210,
            balance: 4580,
            due_date: '2026-11-20',
            paid: false
          }
        ]
      }
    ]

    const summary = computeBudgetMonthSummary({
      period: '2026-11',
      estimates,
      transactions,
      loans,
      people,
      displayCurrency: 'USD',
      ratesMap: { USD_USD: 1 },
      referenceDate: new Date(2026, 10, 8)
    })

    expect(summary.expenseEstimates).toHaveLength(1)
    expect(summary.expenseEstimates[0].realAmountInEstimateCurrency).toBe(600)
    expect(summary.expenseEstimates[0].coveragePct).toBe(60)
    expect(summary.expenseEstimates[0].isCovered).toBe(false)

    // Compromisos: 1 cuota de tarjeta (120) + 1 cuota de préstamo (250) = 370
    expect(summary.commitments).toHaveLength(2)
    expect(summary.totalCommitmentsDisplay).toBe(370)

    // Margen proyectado: 3000 - (1000 + 370) = 1630
    expect(summary.projectedSavingsDisplay).toBe(1630)
  })

  it('computeBudgetMonthSummary multiplica estimados semanales/quincenales y excluye del total mensual los anuales fuera de mes', () => {
    const estimates: BudgetEstimate[] = [
      {
        id: 'est-weekly',
        name: 'Supermercado semanal',
        type: 'EXPENSE_ESTIMATE',
        estimated_amount: 50,
        currency: 'USD',
        category_id: 'cat-food',
        due_day: 6,
        due_date: '2026-11-06',
        recurrence: 'WEEKLY',
        preferred_account_id: null,
        is_active: true
      },
      {
        id: 'est-annual-out',
        name: 'Seguro Anual Auto',
        type: 'EXPENSE_ESTIMATE',
        estimated_amount: 600,
        currency: 'USD',
        category_id: 'cat-insurance',
        due_day: 15,
        due_date: '2026-03-15',
        recurrence: 'ANNUAL',
        preferred_account_id: null,
        is_active: true
      },
      {
        id: 'est-biweekly-income',
        name: 'Cobro Quincenal',
        type: 'INCOME_ESTIMATE',
        estimated_amount: 1000,
        currency: 'USD',
        category_id: 'cat-salary',
        due_day: 5,
        due_date: '2026-11-05',
        recurrence: 'BIWEEKLY',
        preferred_account_id: null,
        is_active: true
      }
    ]

    const summary = computeBudgetMonthSummary({
      period: '2026-11',
      estimates,
      transactions: [],
      displayCurrency: 'USD',
      ratesMap: { USD_USD: 1 },
      referenceDate: new Date(2026, 10, 10)
    })

    // Semanal: 4 ocurrencias * 50 = 200; Anual en marzo: 0 en noviembre
    expect(summary.totalExpenseEstimatedDisplay).toBe(200)
    expect(summary.expenseEstimates[0].id).toBe('est-weekly')
    expect(summary.expenseEstimates[0].occurrenceCount).toBe(4)
    expect(summary.expenseEstimates[0].monthlyEstimatedAmount).toBe(200)
    expect(summary.expenseEstimates[1].id).toBe('est-annual-out')
    expect(summary.expenseEstimates[1].isInPeriod).toBe(false)
    expect(summary.expenseEstimates[1].dueStatus).toBe('not_in_period')

    // Quincenal ingreso: 2 ocurrencias * 1000 = 2000
    expect(summary.totalIncomeEstimatedDisplay).toBe(2000)
    expect(summary.projectedSavingsDisplay).toBe(1800)
  })
})
