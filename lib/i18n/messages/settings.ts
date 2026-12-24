/** Copy for `app/settings`. Keys are `settings.*`. */
export const settings = {
  'settings.title': 'Settings',
  'settings.subtitle': 'Manage your API key for txwatch-core backend authentication',

  'settings.banner.active': '✓ Backend API mode active — requests will be authenticated with your API key.',
  'settings.banner.inactive':
    '⚠ NEXT_PUBLIC_API_URL is not set. The app is running in local/mock mode. Set NEXT_PUBLIC_API_URL in .env.local to use the backend.',

  'settings.apiKey.title': 'API Key',
  'settings.apiKey.description':
    'Stored locally in your browser under {storageKey}. Sent as a Bearer token on every request to the txwatch-core API.',
  'settings.apiKey.current': 'Current Key',
  'settings.apiKey.hide': 'Hide',
  'settings.apiKey.reveal': 'Reveal',
  'settings.apiKey.hideLabel': 'Hide key',
  'settings.apiKey.revealLabel': 'Reveal key',
  'settings.apiKey.replace': 'Replace',
  'settings.apiKey.clear': 'Clear',
  'settings.apiKey.newLabel': 'New API Key',
  'settings.apiKey.enterLabel': 'Enter API Key',
  'settings.apiKey.placeholder': 'Paste your txwatch-core API key',
  'settings.apiKey.save': 'Save Key',
  'settings.apiKey.saving': 'Saving...',
  'settings.apiKey.cancel': 'Cancel',
  'settings.apiKey.toast.empty': 'API key cannot be empty',
  'settings.apiKey.toast.saved': 'API key saved',
  'settings.apiKey.toast.cleared': 'API key cleared',

  'settings.explorer.title': 'Explorer Preference',
  'settings.explorer.description': 'Choose which block explorer opens when you click transaction and contract links.',
  'settings.explorer.toast.saved': 'Explorer preference saved',
  'settings.explorer.option.stellar-expert.name': 'Stellar Expert',
  'settings.explorer.option.stellar-expert.description': 'Rich explorer with contract and transaction details.',
  'settings.explorer.option.stellarchain.name': 'StellarChain',
  'settings.explorer.option.stellarchain.description': 'Alternative block explorer for the Stellar network.',
  'settings.explorer.option.horizon.name': 'Horizon (raw JSON)',
  'settings.explorer.option.horizon.description': 'View the raw Horizon API response for the transaction.',

  'settings.test.title': 'Test Connection',
  'settings.test.description': 'Pings the txwatch-core {endpoint} endpoint with your stored API key.',
  'settings.test.button': 'Test Connection',
  'settings.test.testing': 'Testing...',
  'settings.test.connected': 'Connected',
  'settings.test.failed': 'Failed',
  'settings.test.needsKey': 'Save an API key first to test the connection.',
  'settings.test.notConfigured':
    'NEXT_PUBLIC_API_URL is not configured. Set it in .env.local to enable backend connection.',
  'settings.test.result.connected': 'Connected ({status})',
  'settings.test.result.serverError': 'Server returned {status}',
  'settings.test.result.failed': 'Connection failed: {reason}',
  'settings.test.result.failedGeneric': 'Connection failed',

  'settings.sound.title': 'Sound Notifications',
  'settings.sound.description': 'Play a short audio tone when a new alert arrives via WebSocket.',
  'settings.sound.label': 'Enable sound notifications',

  'settings.push.title': 'Browser Push Notifications',
  'settings.push.description':
    'Send a browser notification when a new alert arrives via WebSocket. Your browser will request permission on the first alert.',
  'settings.push.label': 'Enable browser push notifications',
} as const
