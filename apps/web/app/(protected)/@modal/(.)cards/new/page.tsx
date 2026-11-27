import { createClient } from '@/lib/supabase/server'
import { CreditCardForm } from '@/components/cards/CreditCardForm'
import { Modal } from '@/components/Modal'
import type { Institution } from '@/lib/types'

export default async function NewCreditCardModal({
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
    <Modal title="Nueva tarjeta de crédito">
      <CreditCardForm institutions={institutions ?? []} defaultInstitutionId={institutionId} />
    </Modal>
  )
}
