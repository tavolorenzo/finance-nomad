import { describe, it, expect, beforeEach } from 'vitest'
import {
  SIDEBAR_PINNED_COOKIE_NAME,
  SIDEBAR_PINNED_STORAGE_KEY,
  parseSidebarPinned,
  persistSidebarPinned,
  readSidebarPinnedCookie,
  readStoredSidebarPinned
} from './sidebar'

describe('sidebar preference utility', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.cookie = `${SIDEBAR_PINNED_COOKIE_NAME}=; path=/; max-age=0`
  })

  it('parsea valores válidos e ignora inválidos', () => {
    expect(parseSidebarPinned(true)).toBe(true)
    expect(parseSidebarPinned('true')).toBe(true)
    expect(parseSidebarPinned('1')).toBe(true)
    expect(parseSidebarPinned(false)).toBe(false)
    expect(parseSidebarPinned('false')).toBe(false)
    expect(parseSidebarPinned('0')).toBe(false)
    expect(parseSidebarPinned(null)).toBeNull()
    expect(parseSidebarPinned('invalid')).toBeNull()
  })

  it('extrae el valor desde una cadena de cookies', () => {
    expect(readSidebarPinnedCookie(`foo=bar; ${SIDEBAR_PINNED_COOKIE_NAME}=true`)).toBe(true)
    expect(readSidebarPinnedCookie(`${SIDEBAR_PINNED_COOKIE_NAME}=false; baz=1`)).toBe(false)
    expect(readSidebarPinnedCookie('foo=bar')).toBeNull()
  })

  it('persiste en localStorage y cookie y los vuelve a leer', () => {
    expect(readStoredSidebarPinned()).toBeNull()

    persistSidebarPinned(true)
    expect(window.localStorage.getItem(SIDEBAR_PINNED_STORAGE_KEY)).toBe('true')
    expect(document.cookie).toContain(`${SIDEBAR_PINNED_COOKIE_NAME}=true`)
    expect(readStoredSidebarPinned()).toBe(true)

    persistSidebarPinned(false)
    expect(window.localStorage.getItem(SIDEBAR_PINNED_STORAGE_KEY)).toBe('false')
    expect(document.cookie).toContain(`${SIDEBAR_PINNED_COOKIE_NAME}=false`)
    expect(readStoredSidebarPinned()).toBe(false)
  })

  it('cae a cookie cuando localStorage está vacío', () => {
    document.cookie = `${SIDEBAR_PINNED_COOKIE_NAME}=true; path=/`
    expect(readStoredSidebarPinned()).toBe(true)
  })
})
