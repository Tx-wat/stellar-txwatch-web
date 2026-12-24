/** Copy for `app/contracts` (the contract list). Keys are `contracts.*`. */
export const contracts = {
  'contracts.pageTitle': 'Contracts · TxWatch',
  'contracts.ungrouped': 'Ungrouped',

  'contracts.import.button': 'Import CSV',
  'contracts.import.summary': '{imported} contracts imported, {skipped} skipped',
  'contracts.import.dismiss': 'Dismiss import summary',
  'contracts.import.errorWithLine': 'Line {line}: {message}',

  'contracts.card.select': 'Select {label}',
  'contracts.card.ariaLabel':
    '{label} contract card. Use arrow keys to navigate, Enter to open, Space to select.',

  'contracts.recent.title': 'Recently Viewed',
  'contracts.recent.ariaLabel': 'Recently viewed contracts',

  'contracts.empty.none.title': 'No contracts yet',
  'contracts.empty.none.description':
    'Add a contract to start monitoring its activity, or import a CSV to register many at once.',
  'contracts.empty.none.action': 'Add Contract',
  'contracts.empty.filtered.title.search': 'No contracts match your search',
  'contracts.empty.filtered.title.default': 'No contracts found',
  'contracts.empty.filtered.description.search':
    'No contracts match "{query}" with the current network filter. Clear the search to see more.',
  'contracts.empty.filtered.description.default':
    'No contracts match the active network filter. Try selecting a different network.',
  'contracts.empty.filtered.action': 'Clear Filters',

  'contracts.loadingMore': 'Loading more…',
  'contracts.allLoaded': 'All {count} contracts loaded',

  'contracts.pagination.status': 'Page {page} of {totalPages}',
  'contracts.pagination.previous': 'Previous',
  'contracts.pagination.next': 'Next',

  'contracts.footer.contracts.one': '{count} contract',
  'contracts.footer.contracts.other': '{count} contracts',
  'contracts.footer.rules.one': '{count} rule',
  'contracts.footer.rules.other': '{count} rules',
  'contracts.footer.alertsToday.one': '{count} alert today',
  'contracts.footer.alertsToday.other': '{count} alerts today',
} as const
