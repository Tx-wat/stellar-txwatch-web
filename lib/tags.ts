import type { ContractTag } from '@/types'

/**
 * Contract tag rules (#830). These mirror the validation core applies on
 * import, so a configuration exported from the dashboard loads without errors.
 *
 * The numeric limits and key charset below are the values this dashboard
 * enforces. Confirm them against core's tag validator whenever it changes.
 */
export const TAG_LIMITS = {
  MAX_TAGS: 20,
  MAX_KEY_LENGTH: 32,
  MAX_VALUE_LENGTH: 128,
} as const

/** Keys: letters, digits, underscore, dot and hyphen. Must start with a letter or digit. */
export const TAG_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/

export interface TagValidationError {
  /** Index of the offending row. */
  index: number
  field: 'key' | 'value' | 'duplicate'
  message: string
}

/** Validates a list of tags. An empty array is valid. */
export function validateTags(tags: ContractTag[]): TagValidationError[] {
  const errors: TagValidationError[] = []

  if (tags.length > TAG_LIMITS.MAX_TAGS) {
    errors.push({
      index: -1,
      field: 'duplicate',
      message: `A contract can have at most ${TAG_LIMITS.MAX_TAGS} tags`,
    })
  }

  const seen = new Map<string, number>()
  tags.forEach((tag, index) => {
    const key = tag.key.trim()
    const value = tag.value.trim()

    if (!key) {
      errors.push({ index, field: 'key', message: 'Key is required' })
    } else if (key.length > TAG_LIMITS.MAX_KEY_LENGTH) {
      errors.push({
        index,
        field: 'key',
        message: `Key must be ${TAG_LIMITS.MAX_KEY_LENGTH} characters or less`,
      })
    } else if (!TAG_KEY_PATTERN.test(key)) {
      errors.push({
        index,
        field: 'key',
        message: 'Key may only contain letters, digits, ".", "_" and "-", and must start with a letter or digit',
      })
    } else {
      const previous = seen.get(key)
      if (previous !== undefined) {
        errors.push({ index, field: 'duplicate', message: 'Key is already used by another tag' })
      } else {
        seen.set(key, index)
      }
    }

    if (!value) {
      errors.push({ index, field: 'value', message: 'Value is required' })
    } else if (value.length > TAG_LIMITS.MAX_VALUE_LENGTH) {
      errors.push({
        index,
        field: 'value',
        message: `Value must be ${TAG_LIMITS.MAX_VALUE_LENGTH} characters or less`,
      })
    }
  })

  return errors
}

/**
 * Trims whitespace and drops rows where both fields are blank. Use it right
 * before saving, after validateTags has passed.
 */
export function normalizeTags(tags: ContractTag[]): ContractTag[] {
  return tags
    .map((t) => ({ key: t.key.trim(), value: t.value.trim() }))
    .filter((t) => t.key !== '' || t.value !== '')
}

/** Reads stored tags defensively. Malformed entries are dropped. */
export function readStoredTags(value: unknown): ContractTag[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (t): t is ContractTag =>
      typeof t === 'object' &&
      t !== null &&
      typeof (t as ContractTag).key === 'string' &&
      typeof (t as ContractTag).value === 'string',
  )
}
