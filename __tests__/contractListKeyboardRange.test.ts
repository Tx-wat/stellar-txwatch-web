import { describe, it, expect, vi } from 'vitest'
import { handleContractGridKeyDown } from '@/app/contracts/page'

function makeEvent(key: string, shiftKey: boolean, currentId: string, ids: string[]) {
  const cards = ids.map((id) => {
    const el = { dataset: { contractId: id }, focus: vi.fn() } as any
    return el
  })
  const currentIndex = ids.indexOf(currentId)
  const current = cards[currentIndex]
  return {
    event: {
      key,
      shiftKey,
      preventDefault: vi.fn(),
      target: { closest: () => current },
      currentTarget: { querySelectorAll: () => cards },
    } as any,
    cards,
  }
}

describe('keyboard range extension (#777)', () => {
  it('extends selection on Shift+ArrowDown', () => {
    const toggle = vi.fn()
    const selectRange = vi.fn()
    const router = { push: vi.fn() } as any
    const { event } = makeEvent('ArrowDown', true, 'a', ['a', 'b', 'c'])
    handleContractGridKeyDown(event, router, toggle, selectRange)
    expect(selectRange).toHaveBeenCalledWith(['a', 'b', 'c'], 'b')
    expect(toggle).not.toHaveBeenCalled()
  })

  it('extends selection on Shift+ArrowUp', () => {
    const toggle = vi.fn()
    const selectRange = vi.fn()
    const router = { push: vi.fn() } as any
    const { event } = makeEvent('ArrowUp', true, 'c', ['a', 'b', 'c'])
    handleContractGridKeyDown(event, router, toggle, selectRange)
    expect(selectRange).toHaveBeenCalledWith(['a', 'b', 'c'], 'b')
  })
})
