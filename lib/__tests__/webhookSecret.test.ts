import { describe, it, expect } from 'vitest'
import { detectSecretMode, isEnvReference, validateWebhookSecret } from '@/lib/webhookSecret'

describe('webhookSecret', () => {
  it('accepts the exact ${VAR} grammar in env mode', () => {
    expect(validateWebhookSecret('${TXWATCH_SECRET}', 'env')).toBeNull()
    expect(validateWebhookSecret('${_a1}', 'env')).toBeNull()
  })

  it('rejects malformed references in env mode', () => {
    expect(validateWebhookSecret('$TXWATCH_SECRET', 'env')).not.toBeNull()
    expect(validateWebhookSecret('${1BAD}', 'env')).not.toBeNull()
    expect(validateWebhookSecret('${MY-VAR}', 'env')).not.toBeNull()
    expect(validateWebhookSecret('prefix ${VAR}', 'env')).not.toBeNull()
  })

  it('rejects reference-looking values in plaintext mode', () => {
    expect(validateWebhookSecret('${VAR}', 'plaintext')).not.toBeNull()
    expect(validateWebhookSecret('abc123', 'plaintext')).toBeNull()
  })

  it('treats empty values as valid (secret is optional)', () => {
    expect(validateWebhookSecret('', 'env')).toBeNull()
    expect(validateWebhookSecret('   ', 'plaintext')).toBeNull()
  })

  it('detects the mode a stored secret should open in', () => {
    expect(detectSecretMode('${TXWATCH_SECRET}')).toBe('env')
    expect(detectSecretMode('abc123')).toBe('plaintext')
    expect(detectSecretMode(undefined)).toBe('plaintext')
    expect(isEnvReference('${X}')).toBe(true)
  })
})
