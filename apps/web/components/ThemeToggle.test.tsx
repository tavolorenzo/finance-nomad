import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ThemeToggle } from './ThemeToggle'
import { THEME_COOKIE_NAME, readThemeCookieFromString } from '@/lib/theme'

const mockUpdateTheme = vi.fn()

vi.mock('@/app/(protected)/settings/actions', () => ({
  updateTheme: (...args: unknown[]) => mockUpdateTheme(...args)
}))

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear()
    document.cookie = `${THEME_COOKIE_NAME}=; path=/; max-age=0`
    document.documentElement.removeAttribute('data-theme')
    vi.clearAllMocks()
    mockUpdateTheme.mockResolvedValue(undefined)
  })

  it('renderiza botones de tema claro, oscuro y sistema', () => {
    render(<ThemeToggle />)
    expect(screen.getByRole('button', { name: /claro/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /oscuro/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sistema/i })).toBeInTheDocument()
  })

  it('aplica tema claro al hacer click y lo guarda en localStorage, cookie y Supabase', () => {
    render(<ThemeToggle />)
    fireEvent.click(screen.getByRole('button', { name: /claro/i }))

    expect(localStorage.getItem('theme')).toBe('light')
    expect(readThemeCookieFromString(document.cookie)).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(mockUpdateTheme).toHaveBeenCalledWith('light')
  })

  it('aplica tema oscuro al hacer click y lo guarda en localStorage, cookie y Supabase', () => {
    render(<ThemeToggle />)
    fireEvent.click(screen.getByRole('button', { name: /oscuro/i }))

    expect(localStorage.getItem('theme')).toBe('dark')
    expect(readThemeCookieFromString(document.cookie)).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(mockUpdateTheme).toHaveBeenCalledWith('dark')
  })

  it('aplica tema sistema guardando system y removiendo data-theme del documento', () => {
    localStorage.setItem('theme', 'dark')
    document.documentElement.setAttribute('data-theme', 'dark')
    render(<ThemeToggle />)

    fireEvent.click(screen.getByRole('button', { name: /sistema/i }))
    expect(localStorage.getItem('theme')).toBe('system')
    expect(readThemeCookieFromString(document.cookie)).toBe('system')
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
    expect(mockUpdateTheme).toHaveBeenCalledWith('system')
  })

  it('adopta initialTheme proveniente de Supabase cuando no hay valor local', () => {
    render(<ThemeToggle initialTheme="dark" />)
    expect(localStorage.getItem('theme')).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })
})
