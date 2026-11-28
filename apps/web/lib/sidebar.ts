export const SIDEBAR_PINNED_STORAGE_KEY = 'fn_sidebar_pinned'
export const SIDEBAR_PINNED_COOKIE_NAME = 'fn_sidebar_pinned'
export const SIDEBAR_PINNED_COOKIE_MAX_AGE = 60 * 60 * 24 * 365 // 1 año

export function parseSidebarPinned(value: unknown): boolean | null {
  if (value === true || value === 'true' || value === '1') return true
  if (value === false || value === 'false' || value === '0') return false
  return null
}

export function readSidebarPinnedCookie(cookieString: string): boolean | null {
  const match = cookieString.match(
    new RegExp(`(?:^|;\\s*)${SIDEBAR_PINNED_COOKIE_NAME}=(true|false|1|0)(?:;|$)`)
  )
  return match ? parseSidebarPinned(match[1]) : null
}

/**
 * Lee la preferencia de barra lateral fijada desde localStorage (prioritario) o cookie.
 * Devuelve null si el dispositivo aún no tiene preferencia guardada (default: colapsada).
 */
export function readStoredSidebarPinned(): boolean | null {
  if (typeof window === 'undefined') return null

  try {
    const saved = window.localStorage.getItem(SIDEBAR_PINNED_STORAGE_KEY)
    const parsed = parseSidebarPinned(saved)
    if (parsed !== null) return parsed
  } catch {
    // localStorage no disponible
  }

  try {
    return readSidebarPinnedCookie(document.cookie)
  } catch {
    return null
  }
}

/**
 * Persiste el estado fijado de la barra lateral en localStorage y cookie (para SSR sin saltos).
 */
export function persistSidebarPinned(pinned: boolean): void {
  const serialized = pinned ? 'true' : 'false'

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SIDEBAR_PINNED_STORAGE_KEY, serialized)
    } catch {
      // Ignorar si localStorage está bloqueado o lleno
    }
  }

  if (typeof document !== 'undefined') {
    try {
      document.cookie = `${SIDEBAR_PINNED_COOKIE_NAME}=${serialized}; path=/; max-age=${SIDEBAR_PINNED_COOKIE_MAX_AGE}; SameSite=Lax`
    } catch {
      // Ignorar si cookies no están disponibles
    }
  }
}
