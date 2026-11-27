'use client'

import { useEffect } from 'react'
import {
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  getEffectiveThemePreference,
  normalizeTheme
} from '@/lib/theme'

/**
 * Mantiene sincronizado el atributo data-theme del documento ante:
 * - Hidratación inicial en cliente
 * - Cambios del tema en otra pestaña (evento storage)
 * - Cambios del tema del sistema operativo cuando el modo activo es 'system'
 */
export function ThemeSync() {
  useEffect(() => {
    applyThemeToDocument(getEffectiveThemePreference())

    const handleStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY) {
        applyThemeToDocument(normalizeTheme(event.newValue))
      }
    }

    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)')
    const handleMediaChange = () => {
      if (getEffectiveThemePreference() === 'system') {
        applyThemeToDocument('system')
      }
    }

    window.addEventListener('storage', handleStorage)
    mediaQuery?.addEventListener?.('change', handleMediaChange)

    return () => {
      window.removeEventListener('storage', handleStorage)
      mediaQuery?.removeEventListener?.('change', handleMediaChange)
    }
  }, [])

  return null
}
