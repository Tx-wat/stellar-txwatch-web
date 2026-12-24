'use client'

import { useEffect, useRef, useCallback, useState } from 'react'
import { useStorageAdapter } from '@/lib/StorageContext'
import type { AlertPayload } from '@/types'
import { playAlertSound, normalizeSoundPreset, clampVolume, DEFAULT_SOUND_PRESET, DEFAULT_SOUND_VOLUME } from '@/lib/alertSounds'

/** WebSocket close codes that indicate an auth rejection. Never retry these. */
const AUTH_CLOSE_CODES = [4001, 4003]

export interface NotificationEventToggles {
  alertFired: boolean
  deliveryFailed: boolean
}

export function shouldNotifyForPayload(
  payload: AlertPayload,
  pushEnabled: boolean | undefined,
  events?: NotificationEventToggles,
): boolean {
  if (!pushEnabled) return false
  // If no explicit per-event config is provided, preserve legacy behavior (notify on all).
  if (!events) return true
  const isDeliveryFailed = payload.delivery_status === 'failed'
  if (isDeliveryFailed) return !!events.deliveryFailed
  return !!events.alertFired
}

/**
 * Connects to the txwatch-core WebSocket endpoint and dispatches incoming
 * alert events through `addAlert` so new deliveries appear without a page
 * refresh. Reconnects automatically on network drops but not on auth failures
 * (close codes 4001/4003).
 *
 * Intended to be mounted once (e.g. in a root layout) when WebSocket
 * updates are desired; `enabled` gates the connection.
 *
 * @param soundEnabled - Play a short Web Audio tone on each new alert.
 * @param pushEnabled  - Fire a browser push notification on each new alert.
 * @param notificationEvents - Per-event opt-ins gating browser notifications.
 */
export interface SoundOptions {
  preset?: string
  volume?: number
}

export function useAlertsWebSocket(
  enabled: boolean,
  soundEnabled?: boolean,
  pushEnabled?: boolean,
  notificationEvents?: NotificationEventToggles,
  soundOptions?: SoundOptions,
) {
  const adapter = useStorageAdapter()
  const wsUrl =
    typeof process !== 'undefined' && process.env.NEXT_PUBLIC_ALERTS_WS_URL
      ? process.env.NEXT_PUBLIC_ALERTS_WS_URL
      : ''
  const reconnectTimer = useRef<number | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)

  const connect = useCallback(() => {
    if (!enabled || !wsUrl) return
    let ws: WebSocket
    try {
      ws = new WebSocket(wsUrl)
    } catch {
      scheduleReconnect()
      return
    }

    ws.onopen = () => {
      setAuthError(null)
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current)
        reconnectTimer.current = null
      }
    }

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as AlertPayload
        if (payload && payload.transaction_hash) {
          adapter.addAlert(payload)

          if (soundEnabled) {
            void playAlertSound({
              preset: normalizeSoundPreset(soundOptions?.preset ?? DEFAULT_SOUND_PRESET),
              volume: clampVolume(soundOptions?.volume ?? DEFAULT_SOUND_VOLUME),
            })
          }

          const notify = shouldNotifyForPayload(payload, pushEnabled, notificationEvents)
          if (notify && typeof window !== 'undefined' && 'Notification' in window) {
            const title = payload.delivery_status === 'failed'
              ? `Delivery failed: ${payload.label}`
              : `Alert: ${payload.label}`
            const body = payload.delivery_status === 'failed'
              ? `Webhook delivery failed for ${payload.rule_triggered}`
              : `Rule: ${payload.rule_triggered}`
            const show = () => {
              try {
                new Notification(title, { body, tag: payload.transaction_hash })
              } catch {
                // Notification failed
              }
            }
            if (Notification.permission === 'granted') {
              show()
            } else if (Notification.permission === 'default') {
              // Permission should be requested from Settings; do not prompt unexpectedly.
            }
          }
        }
      } catch {
        // Ignore malformed alert frames.
      }
    }

    ws.onclose = (event) => {
      if (AUTH_CLOSE_CODES.includes(event.code)) {
        setAuthError(`WebSocket authentication failed (code ${event.code}). Check your API key in Settings.`)
        // Do not schedule a reconnect — retrying will not fix bad credentials.
        return
      }
      scheduleReconnect()
    }

    ws.onerror = () => {
      ws.close()
    }

    function scheduleReconnect() {
      if (!enabled) return
      reconnectTimer.current = window.setTimeout(connect, 3000)
    }

    return () => {
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current)
        reconnectTimer.current = null
      }
      ws.close()
    }
  }, [enabled, wsUrl, adapter, soundEnabled, pushEnabled, notificationEvents?.alertFired, notificationEvents?.deliveryFailed, soundOptions?.preset, soundOptions?.volume])

  useEffect(() => {
    const unsub = connect()
    return unsub
  }, [connect])

  return { authError }
}
