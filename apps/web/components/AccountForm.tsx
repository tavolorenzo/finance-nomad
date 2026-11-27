'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CloudOff } from 'lucide-react'
import { useModal } from '@/components/Modal'
import { createAccount, updateAccount, setAccountActive } from '@/app/(protected)/accounts/actions'
import { useOptionalLedger } from '@/lib/ledger/ledger-context'
import { useOnlineStatus } from '@/lib/hooks/use-online-status'
import type { Account, AccountType, Institution } from '@/lib/types'

const NON_CARD_TYPES: { value: AccountType; label: string }[] = [
  { value: 'checking', label: 'Cuenta corriente' },
  { value: 'savings', label: 'Caja de ahorro' },
  { value: 'investing', label: 'Inversión' },
  { value: 'cash', label: 'Efectivo' }
]
const CREDIT_CARD_TYPE: { value: AccountType; label: string } = {
  value: 'credit_card',
  label: 'Tarjeta de crédito'
}
const BASE_CURRENCIES = ['AUD', 'EUR', 'USD', 'UYU', 'NZD', 'ARS']

export function AccountForm({
  institutions,
  account,
  defaultInstitutionId
}: {
  institutions: Institution[]
  account?: Account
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
      account?.currency_native,
      ledger?.settings?.display_currency,
      ...BASE_CURRENCIES
    ])
  ).filter(Boolean) as string[]

  const isEditingCreditCard = account?.type === 'credit_card'
  const availableTypes = isEditingCreditCard ? [CREDIT_CARD_TYPE] : NON_CARD_TYPES
  const redirectTarget = isEditingCreditCard ? '/cards' : '/accounts'

  const [institutionId, setInstitutionId] = useState(
    account?.institution_id
    ?? (institutions.some((i) => i.id === defaultInstitutionId) ? defaultInstitutionId : undefined)
    ?? institutions[0]?.id
    ?? ''
  )
  const [name, setName] = useState(account?.name ?? '')
  const [type, setType] = useState<AccountType>(account?.type ?? 'checking')
  const [currency, setCurrency] = useState(
    account?.currency_native ?? ledger?.settings?.display_currency ?? 'EUR'
  )
  const [creditLimit, setCreditLimit] = useState(account?.credit_limit?.toString() ?? '')
  const [closingDay, setClosingDay] = useState(account?.closing_day?.toString() ?? '')
  const [initialBalance, setInitialBalance] = useState('')
  const [createdNotice, setCreatedNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function saveAccount(addAnother: boolean) {
    setError(null)
    setCreatedNotice(null)

    if (!isOnline) {
      setError('No tenés conexión a internet. Conectate para continuar.')
      return
    }

    setLoading(true)
    try {
      const parsedClosingDay = closingDay ? parseInt(closingDay, 10) : null
      const parsedInitialBalance =
        !account && type !== 'credit_card' && initialBalance.trim() !== ''
          ? parseFloat(initialBalance)
          : null
      const input = {
        name,
        type,
        currencyNative: currency,
        creditLimit: creditLimit ? parseFloat(creditLimit) : null,
        ...(parsedClosingDay !== null || account?.closing_day != null ? { closingDay: parsedClosingDay } : {}),
        ...(parsedInitialBalance !== null && !isNaN(parsedInitialBalance)
          ? { initialBalance: parsedInitialBalance }
          : {})
      }
      if (account) {
        await updateAccount(account.id, input)
      } else {
        await createAccount({ ...input, institutionId })
      }
      await ledger?.refresh().catch(() => {})

      if (addAnother && !account) {
        const createdName = name.trim()
        setName('')
        setInitialBalance('')
        setCreditLimit('')
        setClosingDay('')
        setCreatedNotice(`Se creó "${createdName}". Podés agregar otro producto en esta institución.`)
        setLoading(false)
        router.refresh()
        return
      }

      if (isModal) {
        close()
      } else {
        router.push(redirectTarget)
      }
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar. Intentá de nuevo.')
      setLoading(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    await saveAccount(false)
  }

  async function handleToggleActive() {
    if (!account) return
    if (!isOnline) {
      setError('No tenés conexión a internet. Conectate para continuar.')
      return
    }

    setLoading(true)
    try {
      await setAccountActive(account.id, !account.is_active)
      await ledger?.refresh().catch(() => {})
      if (isModal) {
        close()
      } else {
        router.push(redirectTarget)
      }
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo desactivar. Intentá de nuevo.')
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="p-4 space-y-3">
      {!isOnline && (
        <div className="bg-surface-2 border border-border rounded-control p-3 text-xs text-text-secondary flex items-start gap-2.5">
          <CloudOff size={16} className="text-text-muted shrink-0 mt-0.5" />
          <p>
            Estás sin conexión. Para {account ? 'modificar' : 'crear'} una cuenta necesitás internet. Los movimientos contables ya registrados se siguen guardando offline normalmente.
          </p>
        </div>
      )}

      {!account && (
        <div>
          <label htmlFor="account-institution" className="block text-sm font-medium text-text-secondary mb-1">
            Institución
          </label>
          <select
            id="account-institution"
            value={institutionId}
            onChange={(e) => setInstitutionId(e.target.value)}
            className="w-full"
            required
          >
            {institutions.map((i) => (
              <option key={i.id} value={i.id}>{i.name}</option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label htmlFor="account-name" className="block text-sm font-medium text-text-secondary mb-1">
          Nombre de la cuenta / producto
        </label>
        <input
          id="account-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={isEditingCreditCard ? 'Ej. Visa Gold, Mastercard Black...' : 'Ej. Cuenta Corriente, Caja de Ahorro, Efectivo...'}
          className="w-full"
          required
          autoFocus
        />
      </div>

      <div>
        <label htmlFor="account-type" className="block text-sm font-medium text-text-secondary mb-1">
          Tipo de cuenta
        </label>
        <select
          id="account-type"
          value={type}
          onChange={(e) => setType(e.target.value as AccountType)}
          disabled={isEditingCreditCard}
          className="w-full disabled:opacity-60"
        >
          {availableTypes.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="account-currency" className="block text-sm font-medium text-text-secondary mb-1">
          Moneda nativa
        </label>
        <select
          id="account-currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          className="w-full"
        >
          {availableCurrencies.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {!account && type !== 'credit_card' && (
        <div>
          <label htmlFor="account-initial-balance" className="block text-sm font-medium text-text-secondary mb-1">
            Saldo inicial (opcional)
          </label>
          <input
            id="account-initial-balance"
            type="number"
            step="0.01"
            placeholder="0.00"
            value={initialBalance}
            onChange={(e) => setInitialBalance(e.target.value)}
            className="w-full font-mono tabular-nums amount"
          />
          <p className="text-[11px] text-text-muted mt-1">
            Ingresá el saldo actual de la cuenta en {currency} para arrancar sin diferencias (se registra como ajuste inicial y no afecta tus gastos).
          </p>
        </div>
      )}

      {type === 'credit_card' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="account-credit-limit" className="block text-sm font-medium text-text-secondary mb-1">
              Límite de crédito
            </label>
            <input
              id="account-credit-limit"
              type="number"
              step="0.01"
              value={creditLimit}
              onChange={(e) => setCreditLimit(e.target.value)}
              className="w-full"
            />
          </div>
          <div>
            <label htmlFor="account-closing-day" className="block text-sm font-medium text-text-secondary mb-1">
              Día de cierre (opcional)
            </label>
            <input
              id="account-closing-day"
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
      )}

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
        {!isOnline ? 'Sin conexión a internet' : loading ? 'Guardando...' : account ? 'Guardar cambios' : 'Crear cuenta'}
      </button>

      {!account && (
        <button
          type="button"
          onClick={() => {
            if (!name.trim()) {
              setError('Completá el nombre de la cuenta para continuar.')
              return
            }
            saveAccount(true)
          }}
          disabled={loading || !isOnline}
          className="w-full border border-border text-text-primary py-2.5 rounded-control text-sm font-medium hover:bg-surface-1 transition disabled:opacity-50"
        >
          Crear y agregar otro producto
        </button>
      )}

      {account && (
        <button
          type="button"
          onClick={handleToggleActive}
          disabled={loading || !isOnline}
          className="w-full border border-border text-text-primary py-3 rounded-control font-medium hover:bg-surface-2 transition disabled:opacity-50"
        >
          {account.is_active
            ? isEditingCreditCard
              ? 'Desactivar tarjeta'
              : 'Desactivar cuenta'
            : isEditingCreditCard
            ? 'Reactivar tarjeta'
            : 'Reactivar cuenta'}
        </button>
      )}

      {account?.is_active === false && (
        <p className="text-xs text-text-muted text-center">
          Está desactivada — no aparece como opción para cargar movimientos nuevos, pero su historial se conserva.
        </p>
      )}
    </form>
  )
}