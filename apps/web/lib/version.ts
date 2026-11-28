export type AppEnvironment = 'development' | 'staging' | 'production'

export interface EnvironmentInfo {
  version: string
  commitSha: string | null
  env: AppEnvironment
  label: string
  description: string
  isProduction: boolean
  isDevelopment: boolean
  isStaging: boolean
  supabaseHost: string
}

export interface RemoteVersionPayload {
  version?: string
  commitSha?: string | null
  env?: AppEnvironment
  timestamp?: string
}

export interface EnvironmentSwitchTarget {
  label: string
  shortLabel: string
  url: string
  targetEnv: 'development' | 'production'
}

export function getAppVersion(): string {
  return process.env.NEXT_PUBLIC_APP_VERSION || '2.32.1'
}

function normalizeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    return parsed.toString().replace(/\/$/, '')
  } catch {
    return null
  }
}

/**
 * Resuelve el destino del switch de entornos exclusivamente en servidor (variables sin prefijo NEXT_PUBLIC_).
 * Debe entregarse al cliente únicamente cuando el usuario autenticado es ADMIN.
 */
export function getEnvironmentSwitchTarget(): EnvironmentSwitchTarget | null {
  const env = getAppEnvironment()

  if (env === 'production') {
    const devUrl = normalizeHttpUrl(process.env.DEV_APP_URL)
    if (!devUrl) return null
    return {
      label: 'Ir a Desarrollo',
      shortLabel: 'Dev',
      url: devUrl,
      targetEnv: 'development'
    }
  }

  const prodUrl = normalizeHttpUrl(process.env.PROD_APP_URL)
  if (!prodUrl) return null
  return {
    label: 'Ir a Producción',
    shortLabel: 'Prod',
    url: prodUrl,
    targetEnv: 'production'
  }
}

export function getCommitSha(): string | null {
  const raw =
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_GIT_COMMIT_SHA ||
    ''
  const trimmed = raw.trim()
  return trimmed ? trimmed.slice(0, 7) : null
}

/**
 * Compara la versión e identificador de commit activos en el cliente contra la respuesta de /api/version.
 * Retorna true si el servidor publicó una versión SemVer diferente o un nuevo commit en el mismo entorno.
 */
export function isUpdateAvailable(
  clientVersion: string,
  clientCommitSha: string | null | undefined,
  remote: RemoteVersionPayload | null | undefined
): boolean {
  if (!remote) return false

  if (remote.version && remote.version.trim() !== '' && remote.version !== clientVersion) {
    return true
  }

  const normalizedClientSha = clientCommitSha?.trim() || null
  const normalizedRemoteSha = remote.commitSha?.trim() || null
  if (
    normalizedClientSha &&
    normalizedRemoteSha &&
    normalizedClientSha !== normalizedRemoteSha
  ) {
    return true
  }

  return false
}

export function getAppEnvironment(): AppEnvironment {
  // 1. Variable de entorno explícita (útil para override manual)
  const explicit = process.env.NEXT_PUBLIC_APP_ENV?.toLowerCase()
  if (explicit === 'production' || explicit === 'prod') return 'production'
  if (explicit === 'staging' || explicit === 'preview') return 'staging'
  if (explicit === 'development' || explicit === 'dev') return 'development'

  // 2. Entorno provisto por Vercel
  const vercelEnv = process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.VERCEL_ENV
  if (vercelEnv === 'production') return 'production'
  if (vercelEnv === 'preview') return 'staging'
  if (vercelEnv === 'development') return 'development'

  // 3. Fallback a NODE_ENV estándar
  if (process.env.NODE_ENV === 'production') return 'production'
  return 'development'
}

export function getEnvironmentInfo(): EnvironmentInfo {
  const env = getAppEnvironment()
  const version = getAppVersion()
  const commitSha = getCommitSha()

  let supabaseHost = 'No configurado'
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (supabaseUrl) {
    try {
      supabaseHost = new URL(supabaseUrl).host
    } catch {
      supabaseHost = supabaseUrl
    }
  }

  const descriptions: Record<AppEnvironment, string> = {
    development: 'Entorno de desarrollo local. Los datos cargados acá son de prueba y no afectan tu contabilidad real.',
    staging: 'Entorno de pre-producción. Verificá los cambios y flujos antes del pasaje a producción.',
    production: 'Entorno oficial en producción. Operando con tu contabilidad y cuentas reales.'
  }

  const labels: Record<AppEnvironment, string> = {
    development: 'Desarrollo',
    staging: 'Pre-producción',
    production: 'Producción'
  }

  return {
    version,
    commitSha,
    env,
    label: labels[env],
    description: descriptions[env],
    isProduction: env === 'production',
    isDevelopment: env === 'development',
    isStaging: env === 'staging',
    supabaseHost
  }
}
