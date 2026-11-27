'use client'

import { useEffect, useState } from 'react'
import { Sun, Moon, Laptop } from 'lucide-react'
import { updateTheme } from '@/app/(protected)/settings/actions'
import {
  DEFAULT_THEME,
  normalizeTheme,
  persistThemeLocally,
  readStoredTheme,
  type ThemePreference
} from '@/lib/theme'

interface ThemeToggleProps {
  initialTheme?: ThemePreference
}

export function ThemeToggle({ initialTheme }: ThemeToggleProps) {
  const [theme, setTheme] = useState<ThemePreference>(() => normalizeTheme(initialTheme ?? DEFAULT_THEME))

  useEffect(() => {
    const local = readStoredTheme()
    if (local) {
      setTheme(local)
      persistThemeLocally(local)
    } else if (initialTheme) {
      const normalized = normalizeTheme(initialTheme)
      setTheme(normalized)
      persistThemeLocally(normalized)
    } else {
      setTheme(DEFAULT_THEME)
    }
  }, [initialTheme])

  function applyTheme(next: ThemePreference) {
    setTheme(next)
    persistThemeLocally(next)

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      updateTheme(next).catch(() => {
        // En modo offline o fallo de red, la preferencia ya quedó guardada localmente
      })
    }
  }

  return (
    <div className="flex gap-2 flex-wrap">
      <button
        type="button"
        onClick={() => applyTheme('light')}
        className={`flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full ${
          theme === 'light'
            ? 'bg-accent/15 text-accent font-medium'
            : 'border border-border text-text-secondary'
        }`}
      >
        <Sun size={15} />
        Claro
      </button>

      <button
        type="button"
        onClick={() => applyTheme('dark')}
        className={`flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full ${
          theme === 'dark'
            ? 'bg-accent/15 text-accent font-medium'
            : 'border border-border text-text-secondary'
        }`}
      >
        <Moon size={15} />
        Oscuro
      </button>

      <button
        type="button"
        onClick={() => applyTheme('system')}
        className={`flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full ${
          theme === 'system'
            ? 'bg-accent/15 text-accent font-medium'
            : 'border border-border text-text-secondary'
        }`}
      >
        <Laptop size={15} />
        Sistema
      </button>
    </div>
  )
}
