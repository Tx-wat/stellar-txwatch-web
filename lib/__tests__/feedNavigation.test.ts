import { describe, it, expect } from 'vitest'
import { getNextFeedIndex, findFeedIndexByKey } from '@/lib/feedNavigation'

describe('getNextFeedIndex', () => {
  it('moves down and up and clamps at both ends', () => {
    expect(getNextFeedIndex(0, 'ArrowDown', 3)).toBe(1)
    expect(getNextFeedIndex(2, 'ArrowDown', 3)).toBe(2)
    expect(getNextFeedIndex(1, 'ArrowUp', 3)).toBe(0)
    expect(getNextFeedIndex(0, 'ArrowUp', 3)).toBe(0)
  })

  it('starts at the first row when nothing is focused', () => {
    expect(getNextFeedIndex(-1, 'ArrowDown', 3)).toBe(0)
    expect(getNextFeedIndex(-1, 'ArrowUp', 3)).toBe(0)
  })

  it('jumps to the ends with Home and End', () => {
    expect(getNextFeedIndex(1, 'Home', 5)).toBe(0)
    expect(getNextFeedIndex(1, 'End', 5)).toBe(4)
  })

  it('ignores other keys and empty lists', () => {
    expect(getNextFeedIndex(0, 'a', 3)).toBeNull()
    expect(getNextFeedIndex(0, 'ArrowDown', 0)).toBeNull()
  })
})

describe('findFeedIndexByKey', () => {
  it('follows a row to its new position after a reorder', () => {
    expect(findFeedIndexByKey(['a', 'b', 'c'], 'b')).toBe(1)
    expect(findFeedIndexByKey(['new', 'a', 'b'], 'b')).toBe(2)
  })

  it('returns -1 when the row was removed or nothing was focused', () => {
    expect(findFeedIndexByKey(['a'], 'gone')).toBe(-1)
    expect(findFeedIndexByKey(['a'], null)).toBe(-1)
  })
})
