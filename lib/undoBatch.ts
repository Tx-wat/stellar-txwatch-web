import type { AlertPayload, WatchedContract } from '@/types'
import { addAlert, deleteContract, restoreContract } from '@/lib/storage'

/** A contract removed by an action, with the alert history it took along. */
export interface UndoMember {
  contract: WatchedContract
  alerts: AlertPayload[]
  /** Unix ms when this member was deleted. */
  deletedAt: number
}

/** Everything one user action deleted. It is restored or expired as a unit. */
export interface UndoBatch {
  id: string
  members: UndoMember[]
}

export interface UndoSnapshot {
  contract: WatchedContract
  alerts: AlertPayload[]
}

/** Captures the members of a batch just before they are deleted. */
export function createUndoBatch(snapshots: UndoSnapshot[], now: number = Date.now()): UndoBatch {
  return {
    id: `batch-${now}-${snapshots.length}`,
    members: snapshots.map((snapshot) => ({ ...snapshot, deletedAt: now })),
  }
}

/** Members still inside the undo window. Anything older is never restored. */
export function membersWithinWindow(batch: UndoBatch, now: number, windowMs: number): UndoMember[] {
  return batch.members.filter((member) => now - member.deletedAt < windowMs)
}

/**
 * Expiry sweep: drops members past the window. Returns null when nothing is
 * left, so callers can hide the undo control.
 */
export function sweepUndoBatch(
  batch: UndoBatch | null,
  now: number,
  windowMs: number
): UndoBatch | null {
  if (!batch) return null
  const members = membersWithinWindow(batch, now, windowMs)
  return members.length > 0 ? { ...batch, members } : null
}

export interface RestoreResult {
  restored: number
}

/**
 * Restores every member still inside the window as one unit. If any write
 * fails, the members already restored are removed again and the error is
 * rethrown, so the batch never ends up half restored.
 */
export function restoreUndoBatch(batch: UndoBatch, now: number, windowMs: number): RestoreResult {
  const members = membersWithinWindow(batch, now, windowMs)
  const done: UndoMember[] = []
  try {
    for (const member of members) {
      restoreContract(member.contract)
      done.push(member)
      for (const alert of member.alerts) addAlert(alert)
    }
  } catch (error) {
    // deleteContract also clears the alerts of the contract it removes
    for (const member of done) deleteContract(member.contract.id)
    throw error
  }
  return { restored: done.length }
}
