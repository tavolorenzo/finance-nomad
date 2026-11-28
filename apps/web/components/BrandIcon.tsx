import type { SVGProps } from 'react'

export interface BrandIconProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  /** Tamaño en píxeles (ancho y alto). Por defecto 24. */
  size?: number
  /**
   * - `mark`: Solo el isotipo vectorial sin contenedor (ideal junto a texto o en headers).
   * - `badge`: Isotipo montado sobre una ficha redondeada con `--surface-0` y borde `--border`
   *   (ideal para sidebar colapsado, login o splash).
   */
  variant?: 'mark' | 'badge'
  /** Título accesible opcional. Si se omite, el SVG se marca como decorativo (`aria-hidden`). */
  title?: string
}

/**
 * Isotipo oficial de Finance Nomad ("Meridiano & Ledger").
 * Se adapta automáticamente a modo claro y oscuro mediante tokens CSS de `globals.css`
 * (`--accent`, `--text-primary`, `--surface-0`, `--border`).
 */
export function BrandIcon({
  size = 24,
  variant = 'mark',
  title,
  className = '',
  ...props
}: BrandIconProps) {
  const isDecorative = !title

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      role={isDecorative ? undefined : 'img'}
      aria-hidden={isDecorative ? true : undefined}
      aria-label={title}
      className={`shrink-0 select-none ${className}`.trim()}
      {...props}
    >
      {title ? <title>{title}</title> : null}

      {variant === 'badge' ? (
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx="14"
          fill="var(--surface-0)"
          stroke="var(--border)"
          strokeWidth="2"
        />
      ) : null}

      <g transform={variant === 'badge' ? 'translate(6.4 6.4) scale(0.8)' : undefined}>
        {/* Meridiano global */}
        <circle
          cx="32"
          cy="32"
          r="18"
          stroke="var(--accent)"
          strokeWidth="4.8"
        />
        {/* Barra superior derecha (balance / intercambio) */}
        <rect
          x="30"
          y="23.6"
          width="26"
          height="4.8"
          fill="var(--accent)"
        />
        {/* Barra inferior izquierda (balance / intercambio) */}
        <rect
          x="8"
          y="35.6"
          width="26"
          height="4.8"
          fill="var(--accent)"
        />
        {/* Punto de referencia en tránsito */}
        <circle
          cx="23.5"
          cy="26"
          r="2.7"
          fill="var(--text-primary)"
        />
      </g>
    </svg>
  )
}
