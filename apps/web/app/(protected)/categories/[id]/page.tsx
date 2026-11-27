import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAuthenticatedUser } from '@/lib/supabase/auth-helper'
import { CategoryDetailClient } from '@/components/CategoryDetailClient'
import { UNCATEGORIZED_CATEGORY_ID } from '@/lib/categories/appearance'
import type { Account, Category, MasterTransaction, Person } from '@/lib/types'

export const dynamic = 'force-dynamic'

const INITIAL_LOAD_LIMIT = 50

export default async function CategoryDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>
  searchParams?: Promise<{ period?: string }>
}) {
  const { id } = await params
  const resolvedSearchParams = searchParams ? await searchParams : {}
  const supabase = await createClient()
  const user = await getAuthenticatedUser(supabase)
  if (!user) redirect('/login')

  const todayStr = new Date().toISOString().slice(0, 10)
  const initialPeriod =
    resolvedSearchParams.period && /^\d{4}-\d{2}$/.test(resolvedSearchParams.period)
      ? resolvedSearchParams.period
      : null

  const isUncategorized = id === UNCATEGORIZED_CATEGORY_ID

  let category: Category | null = isUncategorized
    ? {
        id: UNCATEGORIZED_CATEGORY_ID,
        name: 'Sin categoría',
        icon: 'tag',
        color: 'pending',
        is_active: true
      }
    : null

  let initialTransactions: MasterTransaction[] = []
  let totalCount = 0
  let accounts: (Account & { institutions?: { name: string } | null })[] = []
  let categories: Category[] = []
  let people: Person[] = []

  try {
    let txQuery = supabase
      .from('master_transactions')
      .select('*', { count: 'exact' })
      .eq('user_id', user.id)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(0, INITIAL_LOAD_LIMIT - 1)

    if (isUncategorized) {
      txQuery = txQuery.is('category_id', null).in('type', ['OUTCOME', 'INCOME'])
    } else {
      txQuery = txQuery.eq('category_id', id)
    }

    const [catResult, txResult, accountsResult, categoriesResult, peopleResult] =
      await Promise.all([
        isUncategorized
          ? Promise.resolve({ data: category, error: null })
          : supabase
              .from('categories')
              .select('*')
              .eq('id', id)
              .eq('user_id', user.id)
              .maybeSingle<Category>(),
        txQuery.returns<MasterTransaction[]>(),
        supabase
          .from('accounts')
          .select('*, institutions(name)')
          .eq('user_id', user.id)
          .returns<(Account & { institutions?: { name: string } | null })[]>(),
        supabase
          .from('categories')
          .select('*')
          .eq('user_id', user.id)
          .order('name', { ascending: true })
          .returns<Category[]>(),
        supabase
          .from('people')
          .select('*')
          .eq('user_id', user.id)
          .order('name', { ascending: true })
          .returns<Person[]>()
      ])

    if (!isUncategorized) {
      if (!catResult.data) {
        notFound()
      }
      category = catResult.data
    }

    initialTransactions = txResult.data ?? []
    totalCount = txResult.count ?? initialTransactions.length
    accounts = accountsResult.data ?? []
    categories = categoriesResult.data ?? []
    people = peopleResult.data ?? []
  } catch (err: unknown) {
    // Re-lanzar errores de navegación de Next (como notFound)
    if (err && typeof err === 'object' && 'digest' in err) {
      throw err
    }
    // En modo offline, permitimos continuar con un fallback mínimo para hidratación en cliente
    if (!category) {
      category = {
        id,
        name: 'Categoría',
        icon: 'tag',
        color: 'accent',
        is_active: true
      }
    }
  }

  const initialHasMore = totalCount > initialTransactions.length

  return (
    <main className="max-w-4xl mx-auto p-4 md:p-6 space-y-6">
      <CategoryDetailClient
        category={category!}
        isUncategorized={isUncategorized}
        initialTransactions={initialTransactions}
        initialTotalCount={totalCount}
        initialHasMore={initialHasMore}
        initialAccounts={accounts}
        initialCategories={categories}
        initialPeople={people}
        initialPeriod={initialPeriod}
        todayStr={todayStr}
      />
    </main>
  )
}
