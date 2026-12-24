/** Copy for `app/alerts`. Keys are `alerts.*`. */
export const alerts = {
  'alerts.title': 'Global Alert Feed',
  'alerts.subtitle': 'View alerts across all registered contracts',

  'alerts.export.button': 'Export CSV',
  'alerts.export.title': 'Export filtered alerts as CSV',

  'alerts.search.label': 'Search by transaction hash',
  'alerts.search.placeholder': 'Search by transaction hash...',

  'alerts.filter.network': 'Network:',
  'alerts.filter.allNetworks': 'All Networks',
  'alerts.filter.contract': 'Contract:',
  'alerts.filter.allContracts': 'All Contracts',
  'alerts.filter.sort': 'Sort:',
  'alerts.sort.newest': 'Newest First',
  'alerts.sort.oldest': 'Oldest First',

  'alerts.stats.total': 'Total Alerts',
  'alerts.stats.filtered': 'Filtered',
  'alerts.stats.contracts': 'Contracts',
  'alerts.stats.networks': 'Networks',

  'alerts.empty.title': 'No alerts found',
  'alerts.empty.searchHint': 'Try a different transaction hash',
  'alerts.empty.filterHint': 'No alerts match your filters',

  'alerts.amount.xlm': '{amount} XLM',

  'alerts.csv.header.time': 'Time',
  'alerts.csv.header.contract': 'Contract',
  'alerts.csv.header.network': 'Network',
  'alerts.csv.header.rule': 'Rule',
  'alerts.csv.header.ruleName': 'Rule Name',
  'alerts.csv.header.txHash': 'Tx Hash',
  'alerts.csv.header.function': 'Function',
  'alerts.csv.header.amount': 'Amount',
  'alerts.csv.header.deliveryStatus': 'Delivery Status',
  'alerts.csv.header.retryCount': 'Retry Count',
  'alerts.csv.header.lastAttempt': 'Last Attempt',
  'alerts.csv.header.latency': 'Latency',
  'alerts.csv.notAvailable': 'N/A',
  'alerts.csv.unknownStatus': 'unknown',
  'alerts.csv.latency.ms': '{value} ms',
  'alerts.csv.latency.seconds': '{value} s',
} as const
