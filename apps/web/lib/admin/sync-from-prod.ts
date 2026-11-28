import { Client as PgClient, types as pgTypes } from 'pg'
import { createClient as createSupabaseAdminClient, type SupabaseClient } from '@supabase/supabase-js'
import { getAppEnvironment, type AppEnvironment } from '@/lib/version'

// Preservar columnas DATE (OID 1082) como texto exacto YYYY-MM-DD sin corrimiento de huso horario
pgTypes.setTypeParser(1082, (val: string) => val)

export interface SyncFromProdCounts {
  institutions: number
  accounts: number
  categories: number
  people: number
  master_transactions: number
  budget_estimates: number
  loans: number
  loan_installments: number
  portfolio_transactions: number
  user_settings: number
}

export interface SyncFromProdResult {
  ok: true
  prodUserId: string
  devUserId: string
  syncedAt: string
  counts: SyncFromProdCounts
}

export interface SyncEnvironmentConfig {
  devSupabaseUrl: string
  devServiceRoleKey: string
  prodReadonlyDatabaseUrl: string
  prodSyncUserId: string | null
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const INSERT_BATCH_SIZE = 500

export function extractSupabaseProjectRef(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl)
    // https://<ref>.supabase.co
    const apiMatch = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i)
    if (apiMatch && apiMatch[1] !== 'db') {
      return apiMatch[1].toLowerCase()
    }
    // postgresql://...@db.<ref>.supabase.co:5432/postgres
    const dbMatch = parsed.hostname.match(/^db\.([a-z0-9-]+)\.supabase\.co$/i)
    if (dbMatch) {
      return dbMatch[1].toLowerCase()
    }
    // Pooler: postgresql://readonly_sync.<ref>:pass@aws-0-...pooler.supabase.com:6543/postgres
    if (parsed.username && parsed.username.includes('.')) {
      const parts = parsed.username.split('.')
      const ref = parts[parts.length - 1]
      if (ref && ref.length >= 6) {
        return ref.toLowerCase()
      }
    }
    return null
  } catch {
    return null
  }
}

export function validateSyncEnvironmentConfig(
  env: NodeJS.ProcessEnv = process.env,
  appEnv: AppEnvironment = getAppEnvironment()
): { ok: true; config: SyncEnvironmentConfig } | { ok: false; status: number; error: string } {
  if (appEnv === 'production') {
    return {
      ok: false,
      status: 403,
      error: 'La sincronización desde producción solo está permitida en entornos de desarrollo.'
    }
  }

  const devSupabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL?.trim() || ''
  const devServiceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() || ''
  const prodReadonlyDatabaseUrl = env.PROD_READONLY_DATABASE_URL?.trim() || ''
  const prodSyncUserIdRaw = env.PROD_SYNC_USER_ID?.trim() || ''

  if (!devSupabaseUrl || !devServiceRoleKey || !prodReadonlyDatabaseUrl) {
    return {
      ok: false,
      status: 503,
      error:
        'Faltan variables de entorno de sincronización en dev (SUPABASE_SERVICE_ROLE_KEY y PROD_READONLY_DATABASE_URL).'
    }
  }

  let devHost = ''
  let prodHost = ''
  try {
    devHost = new URL(devSupabaseUrl).hostname.toLowerCase()
    prodHost = new URL(prodReadonlyDatabaseUrl).hostname.toLowerCase()
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'Las URLs de conexión de dev o prod no tienen un formato válido.'
    }
  }

  const devRef = extractSupabaseProjectRef(devSupabaseUrl)
  const prodRef = extractSupabaseProjectRef(prodReadonlyDatabaseUrl)

  if (devHost === prodHost || (devRef && prodRef && devRef === prodRef)) {
    return {
      ok: false,
      status: 400,
      error: 'La base origen (prod) y destino (dev) apuntan al mismo proyecto. Operación abortada.'
    }
  }

  if (prodSyncUserIdRaw && !UUID_REGEX.test(prodSyncUserIdRaw)) {
    return {
      ok: false,
      status: 400,
      error: 'PROD_SYNC_USER_ID no tiene un formato UUID válido.'
    }
  }

  return {
    ok: true,
    config: {
      devSupabaseUrl,
      devServiceRoleKey,
      prodReadonlyDatabaseUrl,
      prodSyncUserId: prodSyncUserIdRaw || null
    }
  }
}

export function remapUserRows<T extends Record<string, unknown>>(
  rows: T[],
  targetUserId: string
): T[] {
  return rows.map((row) => ({
    ...row,
    user_id: targetUserId
  }))
}

export function splitParentChildTransactions<
  T extends { parent_transaction_id?: string | null }
>(rows: T[]): { parents: T[]; children: T[] } {
  const parents: T[] = []
  const children: T[] = []
  for (const row of rows) {
    if (row.parent_transaction_id) {
      children.push(row)
    } else {
      parents.push(row)
    }
  }
  return { parents, children }
}

async function insertInBatches(
  devAdmin: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[]
): Promise<void> {
  for (let i = 0; i < rows.length; i += INSERT_BATCH_SIZE) {
    const chunk = rows.slice(i, i + INSERT_BATCH_SIZE)
    const { error } = await devAdmin.from(table).insert(chunk)
    if (error) {
      throw new Error(`Error insertando en ${table}: ${error.message}`)
    }
  }
}

export async function executeSyncFromProd(params: {
  devUserId: string
  devUserEmail: string
  config: SyncEnvironmentConfig
}): Promise<SyncFromProdResult> {
  const { devUserId, devUserEmail, config } = params

  const pgClient = new PgClient({
    connectionString: config.prodReadonlyDatabaseUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
    query_timeout: 30000
  })

  let prodUserId = config.prodSyncUserId
  let prodData: {
    user_settings: Record<string, unknown>[]
    institutions: Record<string, unknown>[]
    accounts: Record<string, unknown>[]
    categories: Record<string, unknown>[]
    people: Record<string, unknown>[]
    master_transactions: Record<string, unknown>[]
    budget_estimates: Record<string, unknown>[]
    loans: Record<string, unknown>[]
    loan_installments: Record<string, unknown>[]
    portfolio_transactions: Record<string, unknown>[]
  }

  // 1. Leer TODA la información de producción en modo SOLO LECTURA antes de tocar dev
  try {
    await pgClient.connect()
    await pgClient.query('SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY')

    if (!prodUserId) {
      const userRes = await pgClient.query<{ id: string }>(
        'select id from auth.users where lower(email) = lower($1) limit 1',
        [devUserEmail]
      )
      prodUserId = userRes.rows[0]?.id ?? null
    }

    if (!prodUserId) {
      throw new Error(
        `No se encontró el usuario (${devUserEmail}) en producción. Configurá PROD_SYNC_USER_ID o verificá los permisos de lectura.`
      )
    }

    const [
      userSettingsRes,
      institutionsRes,
      accountsRes,
      categoriesRes,
      peopleRes,
      masterTxRes,
      budgetRes,
      loansRes,
      loanInstallmentsRes,
      portfolioRes
    ] = await Promise.all([
      pgClient.query('select * from public.user_settings where user_id = $1', [prodUserId]),
      pgClient.query('select * from public.institutions where user_id = $1', [prodUserId]),
      pgClient.query('select * from public.accounts where user_id = $1', [prodUserId]),
      pgClient.query('select * from public.categories where user_id = $1', [prodUserId]),
      pgClient.query('select * from public.people where user_id = $1', [prodUserId]),
      pgClient.query('select * from public.master_transactions where user_id = $1', [prodUserId]),
      pgClient.query('select * from public.budget_estimates where user_id = $1', [prodUserId]),
      pgClient.query('select * from public.loans where user_id = $1', [prodUserId]),
      pgClient.query(
        'select li.* from public.loan_installments li inner join public.loans l on l.id = li.loan_id where l.user_id = $1',
        [prodUserId]
      ),
      pgClient.query('select * from public.portfolio_transactions where user_id = $1', [prodUserId])
    ])

    prodData = {
      user_settings: userSettingsRes.rows,
      institutions: institutionsRes.rows,
      accounts: accountsRes.rows,
      categories: categoriesRes.rows,
      people: peopleRes.rows,
      master_transactions: masterTxRes.rows,
      budget_estimates: budgetRes.rows,
      loans: loansRes.rows,
      loan_installments: loanInstallmentsRes.rows,
      portfolio_transactions: portfolioRes.rows
    }
  } finally {
    await pgClient.end().catch(() => {})
  }

  // 2. Purgar datos del usuario destino en DEV e insertar copia remapeada
  const devAdmin = createSupabaseAdminClient(config.devSupabaseUrl, config.devServiceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  })

  const { error: purgeError } = await devAdmin.rpc('admin_purge_user_ledger_data', {
    p_user_id: devUserId
  })
  if (purgeError) {
    throw new Error(
      `No se pudo purgar la base dev (verificá que la migración 0019 esté ejecutada en dev): ${purgeError.message}`
    )
  }

  const institutions = remapUserRows(prodData.institutions, devUserId)
  const accounts = remapUserRows(prodData.accounts, devUserId)
  const categories = remapUserRows(prodData.categories, devUserId)
  const people = remapUserRows(prodData.people, devUserId)
  const masterTransactions = remapUserRows(prodData.master_transactions, devUserId)
  const budgetEstimates = remapUserRows(prodData.budget_estimates, devUserId)
  const loans = remapUserRows(prodData.loans, devUserId)
  const loanInstallments = prodData.loan_installments
  const portfolioTransactions = remapUserRows(prodData.portfolio_transactions, devUserId)

  await insertInBatches(devAdmin, 'institutions', institutions)
  await insertInBatches(devAdmin, 'accounts', accounts)
  await insertInBatches(devAdmin, 'categories', categories)
  await insertInBatches(devAdmin, 'people', people)

  const { parents, children } = splitParentChildTransactions(
    masterTransactions as Array<Record<string, unknown> & { parent_transaction_id?: string | null }>
  )
  await insertInBatches(devAdmin, 'master_transactions', parents)
  await insertInBatches(devAdmin, 'master_transactions', children)

  await insertInBatches(devAdmin, 'budget_estimates', budgetEstimates)
  await insertInBatches(devAdmin, 'loans', loans)
  await insertInBatches(devAdmin, 'loan_installments', loanInstallments)
  await insertInBatches(devAdmin, 'portfolio_transactions', portfolioTransactions)

  let settingsSynced = 0
  if (prodData.user_settings.length > 0) {
    const sourceSettings = prodData.user_settings[0]
    const { error: settingsError } = await devAdmin.from('user_settings').upsert(
      {
        ...sourceSettings,
        user_id: devUserId,
        // Preservar siempre el rol ADMIN en dev
        user_type: 'ADMIN',
        updated_at: new Date().toISOString()
      },
      { onConflict: 'user_id' }
    )
    if (settingsError) {
      throw new Error(`Error actualizando user_settings en dev: ${settingsError.message}`)
    }
    settingsSynced = 1
  }

  return {
    ok: true,
    prodUserId,
    devUserId,
    syncedAt: new Date().toISOString(),
    counts: {
      institutions: institutions.length,
      accounts: accounts.length,
      categories: categories.length,
      people: people.length,
      master_transactions: masterTransactions.length,
      budget_estimates: budgetEstimates.length,
      loans: loans.length,
      loan_installments: loanInstallments.length,
      portfolio_transactions: portfolioTransactions.length,
      user_settings: settingsSynced
    }
  }
}
