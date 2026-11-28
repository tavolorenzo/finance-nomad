import type { Metadata, Viewport } from 'next'
import { cookies } from 'next/headers'
import { Inter, Space_Grotesk, IBM_Plex_Mono } from 'next/font/google'
import './globals.css'
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister'
import { ThemeSync } from '@/components/ThemeSync'
import { THEME_COOKIE_NAME, THEME_INIT_SCRIPT } from '@/lib/theme'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap'
})

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap'
})

const ibmPlexMono = IBM_Plex_Mono({
  weight: ['400', '500'],
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap'
})

export const metadata: Metadata = {
  title: 'Finance Nomad',
  description: 'Finanzas personales multi-moneda para vida nómada',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Finance Nomad'
  }
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F5F5F2' },
    { media: '(prefers-color-scheme: dark)', color: '#10161F' }
  ]
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieTheme = cookies().get(THEME_COOKIE_NAME)?.value
  const ssrDataTheme = cookieTheme === 'dark' || cookieTheme === 'light' ? cookieTheme : undefined

  return (
    <html lang="es" data-theme={ssrDataTheme} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={`${inter.variable} ${spaceGrotesk.variable} ${ibmPlexMono.variable} font-sans`} suppressHydrationWarning>
        <ThemeSync />
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  )
}
