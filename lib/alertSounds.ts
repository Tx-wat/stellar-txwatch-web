export type AlertSoundPreset = 'beep' | 'chime' | 'ping' | 'low'

export const ALERT_SOUND_PRESETS: { id: AlertSoundPreset; label: string; description: string }[] = [
  { id: 'beep', label: 'Beep', description: 'Bright short beep (default)' },
  { id: 'chime', label: 'Chime', description: 'Two-tone chime' },
  { id: 'ping', label: 'Ping', description: 'High ping' },
  { id: 'low', label: 'Low', description: 'Low gentle tone' },
]

export const DEFAULT_SOUND_PRESET: AlertSoundPreset = 'beep'
export const DEFAULT_SOUND_VOLUME = 0.5 // 0..1

export function clampVolume(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : DEFAULT_SOUND_VOLUME
  return Math.min(1, Math.max(0, n))
}

export function normalizeSoundPreset(v: unknown): AlertSoundPreset {
  return ALERT_SOUND_PRESETS.some((p) => p.id === v) ? (v as AlertSoundPreset) : DEFAULT_SOUND_PRESET
}

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext }

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext || (window as unknown as AudioWindow).webkitAudioContext
  if (!Ctor) return null
  return new Ctor()
}

/** Play a selected alert tone at the configured gain. Fails silently on error. */
export async function playAlertSound(options?: {
  preset?: AlertSoundPreset
  volume?: number
}): Promise<void> {
  try {
    const preset = normalizeSoundPreset(options?.preset)
    const volume = clampVolume(options?.volume)
    if (volume <= 0) return
    const ctx = getAudioContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      // Preview is user-gesture initiated; resume is safe. For background alerts this may fail silently.
      await ctx.resume().catch(() => {})
    }

    const gain = ctx.createGain()
    gain.connect(ctx.destination)
    const now = ctx.currentTime
    // Keep perceived loudness polite; max gain capped.
    const peak = Math.max(0.0001, Math.min(0.2, volume * 0.2))
    gain.gain.setValueAtTime(peak, now)

    const stopAt = schedulePreset(ctx, gain, preset, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, stopAt)
    // Close after playback.
    window.setTimeout(() => { void ctx.close().catch(() => {}) }, Math.ceil((stopAt - now) * 1000) + 50)
  } catch {
    // Silent fallback on error (autoplay/unsupported/AudioContext issues).
  }
}

function schedulePreset(
  ctx: AudioContext,
  gain: GainNode,
  preset: AlertSoundPreset,
  now: number,
): number {
  const osc = ctx.createOscillator()
  osc.connect(gain)

  if (preset === 'chime') {
    osc.type = 'sine'
    osc.frequency.setValueAtTime(660, now)
    osc.frequency.linearRampToValueAtTime(1320, now + 0.12)
    osc.start(now)
    osc.stop(now + 0.45)
    return now + 0.45
  }

  if (preset === 'ping') {
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1200, now)
    osc.frequency.exponentialRampToValueAtTime(700, now + 0.18)
    osc.start(now)
    osc.stop(now + 0.22)
    return now + 0.22
  }

  if (preset === 'low') {
    osc.type = 'sine'
    osc.frequency.setValueAtTime(440, now)
    osc.start(now)
    osc.stop(now + 0.35)
    return now + 0.35
  }

  // beep (default)
  osc.type = 'sine'
  osc.frequency.setValueAtTime(880, now)
  osc.start(now)
  osc.stop(now + 0.4)
  return now + 0.4
}
