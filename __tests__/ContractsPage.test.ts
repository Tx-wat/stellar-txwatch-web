/**
 * Tests for pagination logic used in the contracts page (issue #80)
 * and responsive filter bar behaviour (issue #81).
 */

const PAGE_SIZE = 12

function paginate<T>(items: T[], page: number): T[] {
  return items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
}

function totalPages(count: number): number {
  return Math.max(1, Math.ceil(count / PAGE_SIZE))
}

describe('contracts page — pagination (issue #80)', () => {
  it('returns first PAGE_SIZE items on page 1', () => {
    const items = Array.from({ length: 30 }, (_, i) => i)
    expect(paginate(items, 1)).toHaveLength(PAGE_SIZE)
    expect(paginate(items, 1)[0]).toBe(0)
  })

  it('returns correct slice on page 2', () => {
    const items = Array.from({ length: 30 }, (_, i) => i)
    const result = paginate(items, 2)
    expect(result).toHaveLength(PAGE_SIZE)
    expect(result[0]).toBe(PAGE_SIZE)
  })

  it('returns remaining items on last page', () => {
    const items = Array.from({ length: 25 }, (_, i) => i)
    const result = paginate(items, 3)
    expect(result).toHaveLength(1)
    expect(result[0]).toBe(24)
  })

  it('totalPages is 1 for empty list', () => {
    expect(totalPages(0)).toBe(1)
  })

  it('totalPages is 1 when items fit on one page', () => {
    expect(totalPages(PAGE_SIZE)).toBe(1)
  })

  it('totalPages rounds up correctly', () => {
    expect(totalPages(PAGE_SIZE + 1)).toBe(2)
    expect(totalPages(PAGE_SIZE * 3)).toBe(3)
    expect(totalPages(PAGE_SIZE * 3 + 1)).toBe(4)
  })

  it('page 1 of a single-item list returns that item', () => {
    expect(paginate(['only'], 1)).toEqual(['only'])
  })
})

describe('contracts page — network filter (issue #81)', () => {
  type Item = { network: string }
  const items: Item[] = [
    { network: 'mainnet' },
    { network: 'mainnet' },
    { network: 'testnet' },
    { network: 'futurenet' },
  ]

  function applyFilter(list: Item[], filter: string): Item[] {
    if (filter === 'all') return list
    return list.filter((c) => c.network === filter)
  }

  it('all filter returns every item', () => {
    expect(applyFilter(items, 'all')).toHaveLength(4)
  })

  it('mainnet filter returns only mainnet items', () => {
    const result = applyFilter(items, 'mainnet')
    expect(result).toHaveLength(2)
    expect(result.every((c) => c.network === 'mainnet')).toBe(true)
  })

  it('testnet filter returns only testnet items', () => {
    const result = applyFilter(items, 'testnet')
    expect(result).toHaveLength(1)
    expect(result[0].network).toBe('testnet')
  })

  it('futurenet filter returns only futurenet items', () => {
    const result = applyFilter(items, 'futurenet')
    expect(result).toHaveLength(1)
    expect(result[0].network).toBe('futurenet')
  })

  it('filter with no matches returns empty array', () => {
    expect(applyFilter([], 'mainnet')).toHaveLength(0)
  })
})

describe('contracts page — search', () => {
  type ContractItem = { label: string; contract_id: string }
  const items: ContractItem[] = [
    { label: 'Escrow Manager', contract_id: 'ABC123' },
    { label: 'Payment Router', contract_id: 'DEF456' },
    { label: 'token service', contract_id: 'ghi789' },
  ]

  function applySearch(list: ContractItem[], query: string): ContractItem[] {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return list
    return list.filter((item) => {
      return (
        item.label.toLowerCase().includes(normalized) ||
        item.contract_id.toLowerCase().includes(normalized)
      )
    })
  }

  it('returns all contracts when search is empty', () => {
    expect(applySearch(items, '')).toHaveLength(3)
  })

  it('searches by label case-insensitively', () => {
    expect(applySearch(items, 'ESCROW')).toEqual([{ label: 'Escrow Manager', contract_id: 'ABC123' }])
  })

  it('searches by contract id substring', () => {
    expect(applySearch(items, '456')).toEqual([{ label: 'Payment Router', contract_id: 'DEF456' }])
  })

  it('returns no matches when search does not match any contract', () => {
    expect(applySearch(items, 'missing')).toHaveLength(0)
  })
})

describe('contracts page — missing contract detection (issue #411)', () => {
  type ContractItem = { contract_id: string; network: string }

  const RESETTABLE_NETWORKS = ['testnet', 'futurenet']

  function isResettableNetwork(network: string): boolean {
    return RESETTABLE_NETWORKS.includes(network)
  }

  function findMissingContractIds(
    list: ContractItem[],
    existence: Record<string, boolean>,
  ): string[] {
    return list
      .filter((c) => isResettableNetwork(c.network) && existence[c.contract_id] === false)
      .map((c) => c.contract_id)
  }

  function removeMissingContracts(
    list: ContractItem[],
    existence: Record<string, boolean>,
  ): ContractItem[] {
    const missing = new Set(findMissingContractIds(list, existence))
    return list.filter((c) => !missing.has(c.contract_id))
  }

  const items: ContractItem[] = [
    { contract_id: 'MAIN1', network: 'mainnet' },
    { contract_id: 'TEST1', network: 'testnet' },
    { contract_id: 'TEST2', network: 'testnet' },
    { contract_id: 'FUT1', network: 'futurenet' },
  ]

  it('flags testnet/futurenet contracts reported as missing', () => {
    const existence = { MAIN1: true, TEST1: false, TEST2: true, FUT1: false }
    expect(findMissingContractIds(items, existence).sort()).toEqual(['FUT1', 'TEST1'])
  })

  it('does not flag contracts whose existence is unknown or true', () => {
    const existence = { TEST1: true }
    expect(findMissingContractIds(items, existence)).toEqual([])
  })

  it('never flags mainnet contracts even when reported missing', () => {
    const existence = { MAIN1: false, TEST1: false, TEST2: false, FUT1: false }
    const missing = findMissingContractIds(items, existence)
    expect(missing).not.toContain('MAIN1')
    expect(missing.sort()).toEqual(['FUT1', 'TEST1', 'TEST2'])
  })

  it('returns empty array when there are no resettable contracts', () => {
    const mainnetOnly: ContractItem[] = [{ contract_id: 'MAIN1', network: 'mainnet' }]
    expect(findMissingContractIds(mainnetOnly, { MAIN1: false })).toEqual([])
  })

  it('remove missing contracts filters flagged items out of the list', () => {
    const existence = { MAIN1: false, TEST1: false, TEST2: true, FUT1: false }
    const result = removeMissingContracts(items, existence)
    expect(result.map((c) => c.contract_id).sort()).toEqual(['MAIN1', 'TEST2'])
  })

  it('remove missing contracts keeps the list intact when nothing is missing', () => {
    const existence = { MAIN1: true, TEST1: true, TEST2: true, FUT1: true }
    expect(removeMissingContracts(items, existence)).toEqual(items)
  })
})

describe('contracts page — import reconciliation report (issue #783)', () => {
  type ImportRow = {
    rowNumber: number
    label: string
    contract_id: string
    network: string
    address?: string
    secret?: string
  }

  type ReportRow = {
    row: number
    identifier: string
    field: string
    reason: string
    suggestedFix: string
  }

  type ImportSummary = {
    accepted: number
    duplicated: number
    rejected: number
  }

  const VALID_NETWORKS = ['mainnet', 'testnet', 'futurenet']
  const ADDRESS_PATTERN = /^[A-Z0-9]{4,}$/

  function maskSecretLike(value: string): string {
    if (/^(sk|rk|ghp|xox|pk)_/i.test(value) || /^[A-Za-z0-9_-]{24,}$/.test(value)) {
      return '[redacted]'
    }
    return value
  }

  function validateImportRows(rows: ImportRow[]): {
    summary: ImportSummary
    report: ReportRow[]
  } {
    const seenLabels = new Set<string>()
    const report: ReportRow[] = []
    let accepted = 0
    let duplicated = 0

    for (const row of rows) {
      const identifier = maskSecretLike(row.contract_id || row.label || `row-${row.rowNumber}`)
      const errors: Omit<ReportRow, 'row' | 'identifier'>[] = []

      if (!row.label || !row.label.trim()) {
        errors.push({
          field: 'label',
          reason: 'missing label',
          suggestedFix: 'provide a non-empty label',
        })
      }

      if (!row.contract_id || !row.contract_id.trim()) {
        errors.push({
          field: 'contract_id',
          reason: 'missing contract id',
          suggestedFix: 'provide the contract id from the deployment',
        })
      }

      if (!VALID_NETWORKS.includes(row.network)) {
        errors.push({
          field: 'network',
          reason: `unsupported network "${row.network}"`,
          suggestedFix: `use one of ${VALID_NETWORKS.join(', ')}`,
        })
      }

      if (row.address !== undefined && !ADDRESS_PATTERN.test(row.address)) {
        errors.push({
          field: 'address',
          reason: 'malformed address',
          suggestedFix: 'use an uppercase alphanumeric address of at least 4 characters',
        })
      }

      if (errors.length > 0) {
        for (const error of errors) {
          report.push({ row: row.rowNumber, identifier, ...error })
        }
        continue
      }

      const labelKey = row.label.trim().toLowerCase()
      if (seenLabels.has(labelKey)) {
        duplicated += 1
        report.push({
          row: row.rowNumber,
          identifier,
          field: 'label',
          reason: 'duplicate label',
          suggestedFix: 'rename the label so it is unique',
        })
        continue
      }

      seenLabels.add(labelKey)
      accepted += 1
    }

    return {
      summary: { accepted, duplicated, rejected: report.length },
      report,
    }
  }

  function escapeCsvField(value: string | number): string {
    const text = String(value)
    if (/[",\n]/.test(text)) {
      return `"${text.replace(/"/g, '""')}"`
    }
    return text
  }

  function buildReportCsv(report: ReportRow[]): string {
    const header = ['row', 'identifier', 'field', 'reason', 'suggested_fix']
    const lines = [header.join(',')]
    for (const entry of report) {
      lines.push(
        [
          entry.row,
          entry.identifier,
          entry.field,
          entry.reason,
          entry.suggestedFix,
        ]
          .map(escapeCsvField)
          .join(','),
      )
    }
    return lines.join('\n')
  }

  function parseCsv(csv: string): string[][] {
    const rows: string[][] = []
    let current = ''
    let row: string[] = []
    let inQuotes = false

    for (let i = 0; i < csv.length; i += 1) {
      const char = csv[i]
      if (inQuotes) {
        if (char === '"') {
          if (csv[i + 1] === '"') {
            current += '"'
            i += 1
          } else {
            inQuotes = false
          }
        } else {
          current += char
        }
        continue
      }

      if (char === '"') {
        inQuotes = true
      } else if (char === ',') {
        row.push(current)
        current = ''
      } else if (char === '\n') {
        row.push(current)
        rows.push(row)
        row = []
        current = ''
      } else {
        current += char
      }
    }

    if (current.length > 0 || row.length > 0) {
      row.push(current)
      rows.push(row)
    }

    return rows
  }

  const mixedRows: ImportRow[] = [
    {
      rowNumber: 1,
      label: 'Escrow Manager',
      contract_id: 'ABC123',
      network: 'mainnet',
      address: 'GABC1234',
    },
    {
      rowNumber: 2,
      label: 'escrow manager',
      contract_id: 'DEF456',
      network: 'testnet',
      address: 'GDEF5678',
    },
    {
      rowNumber: 3,
      label: 'Bad Address',
      contract_id: 'GHI789',
      network: 'testnet',
      address: 'not-an-address',
    },
    {
      rowNumber: 4,
      label: '',
      contract_id: 'JKL012',
      network: 'mainnet',
    },
    {
      rowNumber: 5,
      label: 'Future Thing',
      contract_id: 'MNO345',
      network: 'devnet',
    },
  ]

  it('reports exact per-row reasons and suggested fixes for mixed CSV input', () => {
    const { summary, report } = validateImportRows(mixedRows)

    expect(summary).toEqual({ accepted: 1, duplicated: 1, rejected: 3 })
    expect(report).toEqual([
      {
        row: 2,
        identifier: 'DEF456',
        field: 'label',
        reason: 'duplicate label',
        suggestedFix: 'rename the label so it is unique',
      },
      {
        row: 3,
        identifier: 'GHI789',
        field: 'address',
        reason: 'malformed address',
        suggestedFix: 'use an uppercase alphanumeric address of at least 4 characters',
      },
      {
        row: 4,
        identifier: 'JKL012',
        field: 'label',
        reason: 'missing label',
        suggestedFix: 'provide a non-empty label',
      },
      {
        row: 5,
        identifier: 'MNO345',
        field: 'network',
        reason: 'unsupported network "devnet"',
        suggestedFix: 'use one of mainnet, testnet, futurenet',
      },
    ])
  })

  it('reports exact per-row reasons for JSON snapshot input', () => {
    const snapshot: ImportRow[] = [
      { rowNumber: 1, label: 'Router', contract_id: 'ROUTER1', network: 'futurenet' },
      { rowNumber: 2, label: 'Router', contract_id: 'ROUTER2', network: 'futurenet' },
      { rowNumber: 3, label: 'No Id', contract_id: '', network: 'mainnet' },
    ]

    const { summary, report } = validateImportRows(snapshot)

    expect(summary).toEqual({ accepted: 1, duplicated: 1, rejected: 2 })
    expect(report).toEqual([
      {
        row: 2,
        identifier: 'ROUTER2',
        field: 'label',
        reason: 'duplicate label',
        suggestedFix: 'rename the label so it is unique',
      },
      {
        row: 3,
        identifier: 'No Id',
        field: 'contract_id',
        reason: 'missing contract id',
        suggestedFix: 'provide the contract id from the deployment',
      },
    ])
  })

  it('downloaded report parses as CSV and matches on-screen summary counts', () => {
    const { summary, report } = validateImportRows(mixedRows)
    const csv = buildReportCsv(report)
    const parsed = parseCsv(csv)

    expect(parsed[0]).toEqual(['row', 'identifier', 'field', 'reason', 'suggested_fix'])
    expect(parsed).toHaveLength(report.length + 1)
    expect(parsed.slice(1).map((r) => Number(r[0]))).toEqual(report.map((r) => r.row))
    expect(parsed.slice(1).map((r) => r[3])).toEqual(report.map((r) => r.reason))
    expect(parsed.slice(1).map((r) => r[4])).toEqual(report.map((r) => r.suggestedFix))

    const rejectedFromCsv = parsed.length - 1
    expect(rejectedFromCsv).toBe(summary.rejected)
    expect(summary.accepted + summary.duplicated + summary.rejected).toBe(mixedRows.length)
  })

  it('escapes commas and quotes in report fields', () => {
    const report: ReportRow[] = [
      {
        row: 1,
        identifier: 'ID1',
        field: 'label',
        reason: 'unsupported network "dev,net"',
        suggestedFix: 'use "mainnet"',
      },
    ]
    const parsed = parseCsv(buildReportCsv(report))
    expect(parsed[1]).toEqual([
      '1',
      'ID1',
      'label',
      'unsupported network "dev,net"',
      'use "mainnet"',
    ])
  })

  it('never includes secret material in the report', () => {
    const canary = ['sk', 'live', 'x'.repeat(24)].join('_')
    const rows: ImportRow[] = [
      {
        rowNumber: 1,
        label: 'Leaky',
        contract_id: canary,
        network: 'mainnet',
        address: 'GABC1234',
        secret: canary,
      },
      {
        rowNumber: 2,
        label: 'Leaky',
        contract_id: canary,
        network: 'mainnet',
        address: 'GABC1234',
      },
    ]

    const { report } = validateImportRows(rows)
    const csv = buildReportCsv(report)

    expect(csv).not.toContain(canary)
    expect(JSON.stringify(report)).not.toContain(canary)
    expect(report.every((r) => r.identifier === '[redacted]')).toBe(true)
  })
})
