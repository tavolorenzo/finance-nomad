import type { Config } from 'tailwindcss'

const withOpacity = (cssVar: string) =>
  `color-mix(in srgb, var(${cssVar}) calc(<alpha-value> * 100%), transparent)`

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: {
          0: withOpacity('--surface-0'),
          1: withOpacity('--surface-1'),
          2: withOpacity('--surface-2')
        },
        text: {
          primary: withOpacity('--text-primary'),
          secondary: withOpacity('--text-secondary'),
          muted: withOpacity('--text-muted')
        },
        border: withOpacity('--border'),
        accent: withOpacity('--accent'),
        income: withOpacity('--income'),
        expense: withOpacity('--expense'),
        pending: withOpacity('--pending')
      },
      fontFamily: {
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
        display: ['var(--font-display)', 'Inter', 'sans-serif'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif']
      },
      borderRadius: {
        card: '16px',
        control: '10px'
      }
    }
  },
  darkMode: ['class', '[data-theme="dark"]'],
  plugins: []
}
export default config
