'use client'

import { useEffect, useState } from 'react'
import { Navigation } from './Navigation'
import { VersionUpdateBanner } from './VersionUpdateBanner'
import { persistSidebarPinned, readStoredSidebarPinned } from '@/lib/sidebar'

interface ProtectedShellProps {
  initialPinned?: boolean
  children: React.ReactNode
}

export function ProtectedShell({ initialPinned = false, children }: ProtectedShellProps) {
  const [isPinned, setIsPinned] = useState(initialPinned)

  useEffect(() => {
    const stored = readStoredSidebarPinned()
    if (stored !== null && stored !== initialPinned) {
      setIsPinned(stored)
    }
  }, [initialPinned])

  const handleTogglePin = () => {
    setIsPinned((prev) => {
      const next = !prev
      persistSidebarPinned(next)
      return next
    })
  }

  return (
    <div>
      <Navigation isPinned={isPinned} onTogglePin={handleTogglePin} />
      <div
        className={`pb-20 md:pb-0 transition-[padding] duration-200 ease-out ${
          isPinned ? 'md:pl-56' : 'md:pl-16'
        }`}
      >
        <VersionUpdateBanner />
        {children}
      </div>
    </div>
  )
}
