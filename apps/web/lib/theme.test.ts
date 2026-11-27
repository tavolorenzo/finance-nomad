import { describe, it, expect, beforeEach } from 'vitest'
import {
  DEFAULT_THEME,
  THEME_COOKIE_NAME,
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  getEffectiveThemePreference,
  isValidTheme,
  normalizeTheme,
  persistThemeLocally,
  readStoredTheme,
  readThemeCookieFromString,
  syncThemeFromRemote
} from './theme'

function clearThemeCookie() {
  document.cookie = `${THEME_COOKIE_NAME}=; path=/; max-age=0`
}

describe('theme utility', () => {
  beforeEach(() => {
    localStorage.clear()
    clearThemeCookie()
    document.documentElement.removeAttribute('data-theme')
  })

  it('usa system como valor por defecto y normaliza valores inválidos', () => {
    expect(DEFAULT_THEME).toBe('system')
    expect(isValidTheme('system')).toBe(true)
    expect(isValidTheme('light')).toBe(true)
    expect(isValidTheme('dark')).toBe(true)
    expect(isValidTheme('sepia')).toBe(false)
    expect(normalizeTheme(undefined)).toBe('system')
    expect(normalizeTheme('invalid')).toBe('system')
    expect(normalizeTheme('dark')).toBe('dark')
  })

  it('extrae correctamente la cookie fn_theme', () => {
    expect(readThemeCookieFromString('foo=1; fn_theme=dark; bar=2')).toBe('dark')
    expect(readThemeCookieFromString('fn_theme=light')).toBe('light')
    expect(readThemeCookieFromString('fn_theme=system')).toBe('system')
    expect(readThemeCookieFromString('fn_theme=invalid')).toBeNull()
    expect(readThemeCookieFromString('')).toBeNull()
  })

  it('aplica data-theme para light/dark y lo remueve para system', () => {
    applyThemeToDocument('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')

    applyThemeToDocument('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

    applyThemeToDocument('system')
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
  })

  it('persiste en localStorage, cookie y DOM al llamar persistThemeLocally', () => {
    persistThemeLocally('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(readThemeCookieFromString(document.cookie)).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')

    persistThemeLocally('system')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system')
    expect(readThemeCookieFromString(document.cookie)).toBe('system')
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
  })

  it('devuelve system por defecto si no hay nada guardado', () => {
    expect(readStoredTheme()).toBeNull()
    expect(getEffectiveThemePreference()).toBe('system')
  })

  it('sincroniza desde remoto solo cuando no existe preferencia local previa', () => {
    // Dispositivo nuevo sin preferencia local: adopta tema remoto
    expect(syncThemeFromRemote('dark')).toBe('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')

    // Ya existe preferencia local ('dark'): no se sobreescribe con remoto
    expect(syncThemeFromRemote('light')).toBe('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })
})
