import { WatchedContract, AlertPayload } from '@/types'
import { StorageAdapter, StorageChange, StorageListener } from '@/lib/storageAdapter'
import { computeLastAlertTimes, deriveAlertId } from '@/lib/storage'

/**
 * Non-persistent StorageAdapter for tests and other environments without
 * localStorage. Returned values are copies so callers cannot mutate state.
 */
export class InMemoryStorageAdapter implements StorageAdapter {
  private contracts: WatchedContract[]
  private alerts: AlertPayload[]
  private lastAlertTimes: Record<string, number> | null = null
  private listeners = new Set<StorageListener>()

  constructor(initial: { contracts?: WatchedContract[]; alerts?: AlertPayload[] } = {}) {
    this.contracts = [...(initial.contracts ?? [])]
    this.alerts = [...(initial.alerts ?? [])]
  }

  private notify(change: StorageChange) {
    if (change === 'alerts') this.lastAlertTimes = null
    this.listeners.forEach((listener) => listener(change))
  }

  async getContracts() {
    return this.contracts.map((c) => ({ ...c }))
  }

  async getContract(id: string) {
    const contract = this.contracts.find((c) => c.id === id)
    return contract ? { ...contract } : undefined
  }

  async saveContract(contract: WatchedContract) {
    this.contracts = [
      ...this.contracts.filter((c) => c.id !== contract.id),
      { ...contract, updated_at: Date.now() },
    ]
    this.notify('contracts')
  }

  async deleteContract(id: string) {
    const contract = this.contracts.find((c) => c.id === id)
    this.contracts = this.contracts.filter((c) => c.id !== id)
    this.notify('contracts')
    if (contract) {
      this.alerts = this.alerts.filter((a) => a.contract_id !== contract.contract_id)
      this.notify('alerts')
    }
  }

  async getAlerts(contractId: string) {
    return this.alerts.filter((a) => a.contract_id === contractId).map((a) => ({ ...a }))
  }

  async getAllAlerts() {
    return this.alerts.map((a) => ({ ...a }))
  }

  async getLastAlertTimes() {
    this.lastAlertTimes ??= computeLastAlertTimes(this.alerts)
    return this.lastAlertTimes
  }

  async addAlert(alert: AlertPayload) {
    const id = alert.id ?? deriveAlertId(alert)
    const normalized = { ...alert, id }
    const matchIndex = this.alerts.findIndex((a) => a.id === id)
    this.alerts =
      matchIndex === -1
        ? [...this.alerts, normalized]
        : this.alerts.map((a, i) => (i === matchIndex ? normalized : a))
    this.notify('alerts')
  }

  async getTodayAlertCount() {
    const start = new Date().setHours(0, 0, 0, 0)
    return this.alerts.filter((a) => a.timestamp >= start).length
  }

  getContractsSnapshot() {
    return this.contracts
  }

  getAllAlertsSnapshot() {
    return this.alerts
  }

  subscribe(listener: StorageListener) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}
