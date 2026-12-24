import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ENV_KEYS, parseEnv } from '@/lib/env'

const URL_KEYS = [
  'NEXT_PUBLIC_API_URL',
  'NEXT_PUBLIC_HORIZON_URL',
  'NEXT_PUBLIC_SOROBAN_RPC_URL',
  'NEXT_PUBLIC_HORIZON_URL_MAINNET',
  'NEXT_PUBLIC_HORIZON_URL_TESTNET',
  'NEXT_PUBLIC_HORIZON_URL_FUTURENET',
  'NEXT_PUBLIC_SOROBAN_RPC_URL_MAINNET',
  'NEXT_PUBLIC_SOROBAN_RPC_URL_TESTNET',
  'NEXT_PUBLIC_SOROBAN_RPC_URL_FUTURENET',
  'WEBHOOK_TEST_URL',
] as const

const PER_NETWORK_KEYS = URL_KEYS.filter((key) => /_(MAINNET|TESTNET|FUTURENET)$/.test(key))

function errorMessage(source: Record<string, string | undefined>): string {
  try {
    parseEnv(source)
  } catch (error) {
    return (error as Error).message
  }
  throw new Error('Expected parseEnv to throw')
}

describe('env schema: defaults', () => {
  it('accepts an empty environment and applies defaults', () => {
    const env = parseEnv({})

    expect(env.NODE_ENV).toBe('development')
    expect(env.DEBUG_STORAGE).toBe(false)
    expect(env.ANALYZE).toBe(false)
    for (const key of URL_KEYS) {
      expect(env[key]).toBe('')
    }
  })

  it.each(['development', 'test', 'production'])('accepts NODE_ENV=%s', (value) => {
    expect(parseEnv({ NODE_ENV: value }).NODE_ENV).toBe(value)
  })

  it('rejects an unknown NODE_ENV', () => {
    expect(errorMessage({ NODE_ENV: 'staging' })).toContain('  - NODE_ENV:')
  })
})

describe.each(URL_KEYS)('env schema: %s', (key) => {
  it('accepts http and https URLs', () => {
    expect(parseEnv({ [key]: 'https://api.example.com' })[key]).toBe('https://api.example.com')
    expect(parseEnv({ [key]: 'http://localhost:8000' })[key]).toBe('http://localhost:8000')
  })

  it('accepts the scheme in any letter case', () => {
    expect(parseEnv({ [key]: 'HTTPS://api.example.com' })[key]).toBe('HTTPS://api.example.com')
  })

  it('treats unset, empty and whitespace-only values as empty', () => {
    expect(parseEnv({ [key]: undefined })[key]).toBe('')
    expect(parseEnv({ [key]: '' })[key]).toBe('')
    expect(parseEnv({ [key]: '   ' })[key]).toBe('')
  })

  it('trims surrounding whitespace', () => {
    expect(parseEnv({ [key]: '  https://api.example.com  ' })[key]).toBe('https://api.example.com')
  })

  it('strips trailing slashes', () => {
    expect(parseEnv({ [key]: 'https://api.example.com/' })[key]).toBe('https://api.example.com')
    expect(parseEnv({ [key]: 'https://api.example.com///' })[key]).toBe('https://api.example.com')
  })

  it('keeps path segments and only strips the trailing slash', () => {
    expect(parseEnv({ [key]: 'https://api.example.com/v1/' })[key]).toBe('https://api.example.com/v1')
  })

  it('rejects values without an http(s) scheme', () => {
    expect(() => parseEnv({ [key]: 'api.example.com' })).toThrow(`${key} must start with http:// or https://`)
    expect(() => parseEnv({ [key]: 'ftp://example.com' })).toThrow(`${key} must start with http:// or https://`)
    expect(() => parseEnv({ [key]: '//example.com' })).toThrow(`${key} must start with http:// or https://`)
  })

  it('rejects values that are not valid URLs', () => {
    expect(() => parseEnv({ [key]: 'http://exa mple.com' })).toThrow(`${key} must be a valid URL`)
  })
})

describe('env schema: per-network override variables', () => {
  it('covers Horizon and Soroban RPC overrides for every network', () => {
    expect(PER_NETWORK_KEYS).toEqual([
      'NEXT_PUBLIC_HORIZON_URL_MAINNET',
      'NEXT_PUBLIC_HORIZON_URL_TESTNET',
      'NEXT_PUBLIC_HORIZON_URL_FUTURENET',
      'NEXT_PUBLIC_SOROBAN_RPC_URL_MAINNET',
      'NEXT_PUBLIC_SOROBAN_RPC_URL_TESTNET',
      'NEXT_PUBLIC_SOROBAN_RPC_URL_FUTURENET',
    ])
  })

  it('parses each override independently of the others', () => {
    const env = parseEnv({
      NEXT_PUBLIC_HORIZON_URL_MAINNET: 'https://horizon.example.com/',
      NEXT_PUBLIC_SOROBAN_RPC_URL_TESTNET: ' https://rpc.example.com ',
    })

    expect(env.NEXT_PUBLIC_HORIZON_URL_MAINNET).toBe('https://horizon.example.com')
    expect(env.NEXT_PUBLIC_SOROBAN_RPC_URL_TESTNET).toBe('https://rpc.example.com')
    expect(env.NEXT_PUBLIC_HORIZON_URL_TESTNET).toBe('')
    expect(env.NEXT_PUBLIC_HORIZON_URL).toBe('')
  })

  it('reports an invalid override by its own variable name', () => {
    expect(errorMessage({ NEXT_PUBLIC_SOROBAN_RPC_URL_FUTURENET: 'rpc.example.com' })).toContain(
      '  - NEXT_PUBLIC_SOROBAN_RPC_URL_FUTURENET: NEXT_PUBLIC_SOROBAN_RPC_URL_FUTURENET must start with http:// or https://',
    )
  })
})

describe.each(['DEBUG_STORAGE', 'ANALYZE'] as const)('env schema: %s boolean', (key) => {
  it('is true only for the exact string "true"', () => {
    expect(parseEnv({ [key]: 'true' })[key]).toBe(true)
  })

  it.each(['false', 'TRUE', 'True', '1', 'yes', ' true', '', undefined])('is false for %j', (value) => {
    expect(parseEnv({ [key]: value })[key]).toBe(false)
  })
})

describe('env schema: error message format', () => {
  it('lists the variable name, the hint and the fix-it footer verbatim', () => {
    expect(errorMessage({ NEXT_PUBLIC_API_URL: 'ftp://example.com' })).toBe(
      [
        'Invalid environment variables:',
        '  - NEXT_PUBLIC_API_URL: NEXT_PUBLIC_API_URL must start with http:// or https:// (e.g. https://api.example.com)',
        '',
        'Fix them in .env.local (see .env.example).',
      ].join('\n'),
    )
  })

  it('uses the valid-URL hint when the scheme is fine but the URL is malformed', () => {
    expect(errorMessage({ NEXT_PUBLIC_HORIZON_URL: 'http://exa mple.com' })).toBe(
      [
        'Invalid environment variables:',
        '  - NEXT_PUBLIC_HORIZON_URL: NEXT_PUBLIC_HORIZON_URL must be a valid URL (e.g. https://api.example.com)',
        '',
        'Fix them in .env.local (see .env.example).',
      ].join('\n'),
    )
  })

  it('reports every invalid variable on its own line, in schema order', () => {
    const message = errorMessage({
      NEXT_PUBLIC_SOROBAN_RPC_URL: 'ftp://rpc.example.com',
      NEXT_PUBLIC_API_URL: 'ftp://api.example.com',
    })
    const lines = message.split('\n')

    expect(lines[0]).toBe('Invalid environment variables:')
    expect(lines[1]).toMatch(/^ {2}- NEXT_PUBLIC_API_URL: /)
    expect(lines[2]).toMatch(/^ {2}- NEXT_PUBLIC_SOROBAN_RPC_URL: /)
    expect(lines[lines.length - 1]).toBe('Fix them in .env.local (see .env.example).')
  })
})

describe('.env.example parity', () => {
  const example = readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf8')
  // Matches `NAME=value` as well as commented-out `# NAME=value` entries.
  const documented = Array.from(example.matchAll(/^\s*#?\s*([A-Z][A-Z0-9_]*)\s*=/gm)).map((m) => m[1])

  it('documents each variable at most once', () => {
    expect(documented.filter((name, index) => documented.indexOf(name) !== index)).toEqual([])
  })

  it('maps every documented variable to a schema field', () => {
    const unknown = documented.filter((name) => !(ENV_KEYS as string[]).includes(name))
    expect(unknown).toEqual([])
  })

  it('documents the per-network override variables', () => {
    for (const key of PER_NETWORK_KEYS) {
      expect(documented).toContain(key)
    }
  })
})
