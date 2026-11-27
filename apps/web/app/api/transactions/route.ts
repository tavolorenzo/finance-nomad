import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getAuthenticatedUser } from '@/lib/supabase/auth-helper'
import { UNCATEGORIZED_CATEGORY_ID } from '@/lib/categories/appearance'
import type { MasterTransaction } from '@/lib/types'

function getPeriodDateRange(period: string): { startDate: string; endDate: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(period)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (month < 1 || month > 12) return null
  const lastDay = new Date(year, month, 0).getDate()
  return {
    startDate: `${match[1]}-${match[2]}-01`,
    endDate: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, '0')}`
  }
}

export async function GET(req: Request) {
  const supabase = await createClient()
  const user = await getAuthenticatedUser(supabase)

  if (!user) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const beforeDate = searchParams.get('beforeDate')
  const categoryId = searchParams.get('categoryId')
  const period = searchParams.get('period')
  const offsetParam = searchParams.get('offset')
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '30', 10)))

  const usesOffset = offsetParam !== null || Boolean(categoryId) || Boolean(period)
  const offset = Math.max(0, parseInt(offsetParam || '0', 10) || 0)

  let query = supabase
    .from('master_transactions')
    .select('*')
    .eq('user_id', user.id)
    .order('date', { ascending: false })
    .order('created_at', { ascending: false })

  if (categoryId === UNCATEGORIZED_CATEGORY_ID) {
    query = query.is('category_id', null).in('type', ['OUTCOME', 'INCOME'])
  } else if (categoryId) {
    query = query.eq('category_id', categoryId)
  }

  if (period) {
    const range = getPeriodDateRange(period)
    if (range) {
      query = query.or(
        `accounting_period.eq.${period},and(accounting_period.is.null,date.gte.${range.startDate},date.lte.${range.endDate})`
      )
    }
  }

  if (usesOffset) {
    // Pedimos limit + 1 para saber con exactitud si quedan más filas
    query = query.range(offset, offset + limit)
  } else {
    query = query.limit(limit)
    if (beforeDate) {
      query = query.lt('date', beforeDate)
    }
  }

  const { data: rows, error } = await query.returns<MasterTransaction[]>()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const allRows = rows ?? []
  const hasMore = usesOffset ? allRows.length > limit : allRows.length === limit
  const transactions = usesOffset ? allRows.slice(0, limit) : allRows
  const nextCursor =
    transactions.length > 0 ? transactions[transactions.length - 1].date : null

  return NextResponse.json({
    transactions,
    hasMore,
    nextCursor,
    nextOffset: usesOffset ? offset + transactions.length : undefined
  })
}
