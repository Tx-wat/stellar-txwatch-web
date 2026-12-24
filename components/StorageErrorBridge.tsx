'use client'

import { useEffect } from 'react'
import { useToastOptional } from '@/components/ToastProvider'
import { onStorageWriteError } from '@/lib/storageLogger'

/**
 * Bridges storage write failures (#749 — quota/serialization errors from
 * saveContract/addAlert/etc.) to a toast with a retry action bound to the
 * exact mutation that failed. Mount once under both ToastProvider and
 * StorageProvider; renders nothing.
 */
export function StorageErrorBridge() {
  const toast = useToastOptional()

  useEffect(() => {
    if (!toast) return
    return onStorageWriteError((ctx) => {
      toast.addToast(
        `Couldn't save your changes — storage write failed (${ctx.action}).`,
        'error',
        8000,
        ctx.retry ? { label: 'Retry', onClick: ctx.retry } : undefined
      )
    })
  }, [toast])

  return null
}
