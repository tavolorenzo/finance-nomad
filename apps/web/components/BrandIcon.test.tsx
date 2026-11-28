import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BrandIcon } from './BrandIcon'

describe('BrandIcon', () => {
  it('renderiza la variante mark por defecto como decorativa con tokens CSS', () => {
    const { container } = render(<BrandIcon />)
    const svg = container.querySelector('svg')

    expect(svg).toBeInTheDocument()
    expect(svg).toHaveAttribute('width', '24')
    expect(svg).toHaveAttribute('height', '24')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).not.toHaveAttribute('role')

    // En variante mark no debe renderizar el contenedor redondeado de badge
    const rects = container.querySelectorAll('rect')
    expect(rects).toHaveLength(2)
    expect(container.querySelector('circle[stroke="var(--accent)"]')).toBeInTheDocument()
    expect(container.querySelector('circle[fill="var(--text-primary)"]')).toBeInTheDocument()
  })

  it('renderiza la variante badge con contenedor semántico y accesibilidad cuando recibe title', () => {
    const { container } = render(<BrandIcon variant="badge" size={36} title="Finance Nomad" />)
    const img = screen.getByRole('img', { name: 'Finance Nomad' })

    expect(img).toBeInTheDocument()
    expect(img).toHaveAttribute('width', '36')
    expect(img).toHaveAttribute('height', '36')
    expect(img).not.toHaveAttribute('aria-hidden')

    // El rect de fondo del badge usa tokens --surface-0 y --border
    const badgeBg = container.querySelector('rect[fill="var(--surface-0)"][stroke="var(--border)"]')
    expect(badgeBg).toBeInTheDocument()
  })
})
