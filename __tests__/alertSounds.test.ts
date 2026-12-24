import { describe, it, expect, beforeEach, vi } from 'vitest'
import { clampVolume, normalizeSoundPreset, playAlertSound, DEFAULT_SOUND_PRESET, DEFAULT_SOUND_VOLUME } from '@/lib/alertSounds'
import { getSettings, saveSettings } from '@/lib/storage'

describe('alert sound settings', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('round-trips sound selection and volume in settings', () => {
    saveSettings({ soundNotification: true, soundPreset: 'chime', soundVolume: 0.25 })
    const s = getSettings()
    expect(s.soundNotification).toBe(true)
    expect(s.soundPreset).toBe('chime')
    expect(s.soundVolume).toBe(0.25)
  })

  it('normalizes preset and clamps volume', () => {
    expect(normalizeSoundPreset('ping')).toBe('ping')
    expect(normalizeSoundPreset('nope')).toBe(DEFAULT_SOUND_PRESET)
    expect(clampVolume(2)).toBe(1)
    expect(clampVolume(-1)).toBe(0)
    expect(clampVolume(undefined)).toBe(DEFAULT_SOUND_VOLUME)
  })

  it('plays selected asset at configured gain with silent fallback on error', async () => {
    const stop = vi.fn()
    const start = vi.fn()
    const close = vi.fn().mockResolvedValue(undefined)
    const resume = vi.fn().mockResolvedValue(undefined)
    const setValueAtTime = vi.fn()
    const exponentialRampToValueAtTime = vi.fn()
    const linearRampToValueAtTime = vi.fn()

    const osc = {
      type: 'sine',
      frequency: { setValueAtTime, exponentialRampToValueAtTime },
      connect: vi.fn(),
      start,
      stop,
    }
    const gainNode = {
      connect: vi.fn(),
      gain: { setValueAtTime, exponentialRampToValueAtTime },
    }

    class FakeAudioContext {
      state = 'running'
      currentTime = 0
      destination = {}
      resume = resume
      close = close
      createOscillator() { return osc as any }
      createGain() { return gainNode as any }
    }

    ;(window as any).AudioContext = FakeAudioContext
    await playAlertSound({ preset: 'ping', volume: 0.5 })

    expect(osc.frequency.setValueAtTime).toHaveBeenCalledWith(1200, 0)
    // peak = min(0.2, 0.5*0.2) = 0.1
    expect(gainNode.gain.setValueAtTime).toHaveBeenCalledWith(0.1, 0)
    expect(start).toHaveBeenCalled()
    expect(stop).toHaveBeenCalled()

    // error path is silent
    ;(window as any).AudioContext = function () { throw new Error('boom') }
    await expect(playAlertSound({ preset: 'beep', volume: 1 })).resolves.toBeUndefined()
  })
})
