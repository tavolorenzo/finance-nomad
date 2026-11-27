import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { CreditCardForm } from '@/components/cards/CreditCardForm'
import type { Institution } from '@/lib/types'

export default async function NewCreditCardPage({
  searchParams
}: {
  searchParams: Promise<{ institutionId?: string }>
}) {
  const { institutionId } = await searchParams
  const supabase = await createClient()
  const { data: institutions } = await supabase
    .from('institutions')
    .select('*')
    .eq('is_active', true)
    .order('name', { ascending: true })
    .returns<Institution[]>()

  return (
    <main className="max-w-md mx-auto p-4 space-y-4">
      <Link
        href="/cards"
        className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text-primary transition"
      >
        <span>←</span>
        <span>Volver a Tarjetas de Crédito</span>
      </Link>
      <h1 className="font-display text-xl font-bold tracking-tight">Nueva tarjeta de crédito</h1>
      <div className="bg-surface-2 border border-border rounded-card">
        <CreditCardForm institutions={institutions ?? []} defaultInstitutionId={institutionId} />
      </div>
    </main>
  )
}
