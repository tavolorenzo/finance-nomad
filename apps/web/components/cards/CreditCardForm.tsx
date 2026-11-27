'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CloudOff, Plus } from 'lucide-react'
import { useModal } from '@/components/Modal'
import { createAccount } from '@/app/(protected)/accounts/actions'
import { createInstitution } from '@/app/(protected)/institutions/actions'
import { useOptionalLedger } from '@/lib/ledger/ledger-context'
import { useOnlineStatus } from '@/lib/hooks/use-online-status'
import type { Institution } from '@/lib/types'

const BASE_CURRENCIES = ['AUD', 'EUR', 'USD', 'UYU', 'NZD', 'ARS']

export function CreditCardForm({
  institutions,
  defaultInstitutionId
}: {
  institutions: Institution[]
  defaultInstitutionId?: string
}) {
  const router = useRouter()
  const { isModal, close } = useModal()
  const ledger = useOptionalLedger()
  const isOnline = useOnlineStatus()

  const activeCurrsFromSettings = (ledger?.settings?.active_currencies || []).map((c) => c.code)
  const availableCurrencies = Array.from(
    new Set([
      ...activeCurrsFromSettings,
      ledger?.settings?.display_currency,
      ...BASE_CURRENCIES
    ])
  ).filter(Boolean) as string[]

  const [localInstitutions, setLocalInstitutions] = useState<Institution[]>(institutions)
  const [institutionMode, setInstitutionMode] = useState<'existing' | 'new'>(
    institutions.length > 0 ? 'existing' : 'new'
  )
  const [institutionId, setInstitutionId] = useState(
    (institutions.some((i) => i.id === defaultInstitutionId) ? defaultInstitutionId : undefined)
    ?? institutions[0]?.id
    ?? ''
  )
  const [newInstitutionName, setNewInstitutionName] = useState('')
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState(ledger?.settings?.display_currency ?? 'EUR')
  const [creditLimit, setCreditLimit] = useState('')
  const [closingDay, setClosingDay] = useState('')
  const [createdNotice, setCreatedNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function saveCreditCard(addAnother: boolean) {
    setError(null)
    setCreatedNotice(null)

    if (!isOnline) {
      setError('No tenés conexión a internet. Conectate para continuar.')
      return
    }

    if (institutionMode === 'new' && !newInstitutionName.trim()) {
      setError('Completá el nombre de la institución para continuar.')
      return
    }

    if (institutionMode === 'existing' && !institutionId) {
      setError('Seleccioná una institución para continuar.')
      return
    }

    if (!name.trim()) {
      setError('Completá el nombre de la tarjeta para continuar.')
      return
    }

    setLoading(true)
    try {
      let targetInstitutionId = institutionId

      if (institutionMode === 'new') {
        const trimmedInstName = newInstitutionName.trim()
        const createdInst = await createInstitution(trimmedInstName, {
          createCashAccount: false
        })
        targetInstitutionId = createdInst.id

        const nextInst: Institution = {
          id: createdInst.id,
          name: trimmedInstName,
          is_active: true
        }
        setLocalInstitutions((prev) => [...prev, nextInst])
        setInstitutionId(createdInst.id)
        setInstitutionMode('existing')
        setNewInstitutionName('')
      }

      const parsedClosingDay = closingDay ? parseInt(closingDay, 10) : null
      await createAccount({
        institutionId: targetInstitutionId,
        name,
        type: 'credit_card',
        currencyNative: currency,
        creditLimit: creditLimit ? parseFloat(creditLimit) : null,
        ...(parsedClosingDay !== null ? { closingDay: parsedClosingDay } : {})
      })

      await ledger?.refresh().catch(() => {})

      if (addAnother) {
        const createdName = name.trim()
        setName('')
        setCreditLimit('')
        setClosingDay('')
        setCreatedNotice(`Se creó "${createdName}". Podés agregar otra tarjeta de crédito.`)
        setLoading(false)
        router.refresh()
        return
      }

      if (isModal) {
        close()
      } else {
        router.push('/cards')
      }
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar. Intentá de nuevo.')
      setLoading(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    await saveCreditCard(false)
  }

  return (
    <form onSubmit={handleSubmit} className="p-4 space-y-3">
      {!isOnline && (
        <div className="bg-surface-2 border border-border rounded-control p-3 text-xs text-text-secondary flex items-start gap-2.5">
          <CloudOff size={16} className="text-text-muted shrink-0 mt-0.5" />
          <p>
            Estás sin conexión. Para crear una tarjeta de crédito necesitás internet. Los movimientos contables ya registrados se siguen guardando offline normalmente.
          </p>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <label
            htmlFor={institutionMode === 'new' ? 'card-new-institution' : 'card-institution'}
            className="block text-sm font-medium text-text-secondary"
          >
            {institutionMode === 'new' ? 'Nueva institución emisora' : 'Institución emisora'}
          </label>
          {localInstitutions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setError(null)
                setInstitutionMode((prev) => (prev === 'existing' ? 'new' : 'existing'))
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              {institutionMode === 'existing' ? (
                <>
                  <Plus size={12} /> Nueva institución
                </>
              ) : (
                'Usar existente'
              )}
            </button>
          )}
        </div>

        {institutionMode === 'existing' ? (
          <select
            id="card-institution"
            value={institutionId}
            onChange={(e) => setInstitutionId(e.target.value)}
            className="w-full"
            required
          >
            {localInstitutions.map((i) => (
              <option key={i.id} value={i.id}>{i.name}</option>
            ))}
          </select>
        ) : (
          <div>
            <input
              id="card-new-institution"
              type="text"
              value={newInstitutionName}
              onChange={(e) => setNewInstitutionName(e.target.value)}
              placeholder="Ej. Itaú, Santander, Scotiabank..."
              className="w-full"
              required
              autoFocus={localInstitutions.length === 0}
            />
            <p className="text-[11px] text-text-muted mt-1">
              Creamos esta institución automáticamente y vinculamos tu tarjeta de crédito.
            </p>
          </div>
        )}
      </div>

      <div>
        <label htmlFor="card-name" className="block text-sm font-medium text-text-secondary mb-1">
          Nombre de la tarjeta
        </label>
        <input
          id="card-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej. Visa Gold, Mastercard Black, Amex..."
          className="w-full"
          required
          autoFocus={localInstitutions.length > 0}
        />
      </div>

      <div>
        <label htmlFor="card-currency" className="block text-sm font-medium text-text-secondary mb-1">
          Moneda nativa
        </label>
        <select
          id="card-currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          className="w-full"
        >
          {availableCurrencies.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="card-credit-limit" className="block text-sm font-medium text-text-secondary mb-1">
            Límite de crédito
          </label>
          <input
            id="card-credit-limit"
            type="number"
            step="0.01"
            value={creditLimit}
            onChange={(e) => setCreditLimit(e.target.value)}
            className="w-full font-mono tabular-nums amount"
          />
        </div>
        <div>
          <label htmlFor="card-closing-day" className="block text-sm font-medium text-text-secondary mb-1">
            Día de cierre (opcional)
          </label>
          <input
            id="card-closing-day"
            type="number"
            min="1"
            max="31"
            placeholder="Ej. 24"
            value={closingDay}
            onChange={(e) => setClosingDay(e.target.value)}
            className="w-full font-mono"
          />
          <p className="text-[11px] text-text-muted mt-1">
            Si lo configurás, sugeriremos el próximo resumen cuando cargues compras posteriores al cierre.
          </p>
        </div>
      </div>

      {createdNotice && (
        <p className="text-xs text-income font-medium bg-surface-1 border border-border rounded-control p-2.5">
          {createdNotice}
        </p>
      )}

      {error && <p className="text-sm text-expense font-medium">{error}</p>}

      <button
        type="submit"
        disabled={loading || !isOnline}
        className="w-full bg-accent text-[color:var(--on-accent)] py-3 rounded-control font-medium hover:opacity-90 transition disabled:opacity-50"
      >
        {!isOnline ? 'Sin conexión a internet' : loading ? 'Guardando...' : 'Crear tarjeta de crédito'}
      </button>

      <button
        type="button"
        onClick={() => saveCreditCard(true)}
        disabled={loading || !isOnline}
        className="w-full border border-border text-text-primary py-2.5 rounded-control text-sm font-medium hover:bg-surface-1 transition disabled:opacity-50"
      >
        Crear y agregar otra tarjeta
      </button>
    </form>
  )
}
