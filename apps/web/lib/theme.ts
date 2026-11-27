export type ThemePreference = 'system' | 'light' | 'dark'

export const DEFAULT_THEME: ThemePreference = 'system'
export const THEME_STORAGE_KEY = 'theme'
export const THEME_COOKIE_NAME = 'fn_theme'
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365 // 1 año

export function isValidTheme(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark'
}

export function normalizeTheme(value: unknown): ThemePreference {
  return isValidTheme(value) ? value : DEFAULT_THEME
}

export function readThemeCookieFromString(cookieString: string): ThemePreference | null {
  const match = cookieString.match(new RegExp(`(?:^|;\\s*)${THEME_COOKIE_NAME}=(dark|light|system)(?:;|$)`))
  return match && isValidTheme(match[1]) ? match[1] : null
}

/**
 * Lee la preferencia guardada localmente (localStorage primero, luego cookie).
 * Devuelve null si el dispositivo aún no tiene ninguna preferencia guardada.
 */
export function readStoredTheme(): ThemePreference | null {
  if (typeof window === 'undefined') return null

  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (isValidTheme(saved)) {
      return saved
    }
  } catch {
    // localStorage no disponible
  }

  try {
    return readThemeCookieFromString(document.cookie)
  } catch {
    return null
  }
}

export function getEffectiveThemePreference(): ThemePreference {
  return readStoredTheme() ?? DEFAULT_THEME
}

/**
 * Aplica la preferencia al atributo data-theme del elemento raíz <html>.
 * En modo 'system', remueve data-theme para que @media (prefers-color-scheme: dark)
 * en globals.css resuelva el tema nativamente sin FOUC.
 */
export function applyThemeToDocument(theme: ThemePreference): void {
  if (typeof document === 'undefined') return

  if (theme === 'light' || theme === 'dark') {
    document.documentElement.setAttribute('data-theme', theme)
  } else {
    document.documentElement.removeAttribute('data-theme')
  }
}

/**
 * Persiste la preferencia en localStorage y cookie (para SSR sin parpadeo)
 * y la aplica de inmediato al DOM.
 */
export function persistThemeLocally(theme: ThemePreference): void {
  const normalized = normalizeTheme(theme)

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized)
    } catch {
      // Ignorar si localStorage está bloqueado o lleno
    }
  }

  if (typeof document !== 'undefined') {
    try {
      document.cookie = `${THEME_COOKIE_NAME}=${normalized}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; SameSite=Lax`
    } catch {
      // Ignorar si cookies no están disponibles
    }
  }

  applyThemeToDocument(normalized)
}

/**
 * Sincroniza la preferencia de tema proveniente de Supabase/bootstrap cuando el dispositivo
 * todavía no tiene una preferencia local guardada (ej. nuevo navegador o sesión incógnito).
 */
export function syncThemeFromRemote(remoteTheme: unknown): ThemePreference {
  const local = readStoredTheme()
  if (local) {
    applyThemeToDocument(local)
    return local
  }

  const normalized = normalizeTheme(remoteTheme)
  persistThemeLocally(normalized)
  return normalized
}

/**
 * Script inline pre-paint para <head> en RootLayout.
 * Garantiza coherencia incluso cuando el Service Worker sirve HTML desde caché offline.
 */
export const THEME_INIT_SCRIPT = `
try {
  var saved = localStorage.getItem('${THEME_STORAGE_KEY}');
  if (saved === 'dark' || saved === 'light') {
    document.documentElement.setAttribute('data-theme', saved);
  } else if (saved === 'system') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    var m = document.cookie.match(/(?:^|;\\s*)${THEME_COOKIE_NAME}=(dark|light|system)(?:;|$)/);
    if (m && (m[1] === 'dark' || m[1] === 'light')) {
      document.documentElement.setAttribute('data-theme', m[1]);
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  }
} catch (e) {}
`.trim()
