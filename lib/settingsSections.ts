/**
 * Registry of settings sections. Section ids are stable anchors: they are
 * used as URL fragments (`/settings#sound`), by the section nav, and by
 * shortcuts, so renaming one breaks deep links from other surfaces.
 */
export interface SettingsSection {
  /** Stable DOM id and URL fragment. Do not rename once shipped. */
  id: string
  label: string
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: 'api-key', label: 'API Key' },
  { id: 'explorer', label: 'Explorer Preference' },
  { id: 'connection', label: 'Test Connection' },
  { id: 'sound', label: 'Sound Notifications' },
  { id: 'push', label: 'Browser Push Notifications' },
  { id: 'storage', label: 'Storage Usage' },
  { id: 'diagnostics', label: 'Storage Diagnostics' },
]

/** Keyboard bindings for moving between settings sections (shown in the help overlay). */
export const SETTINGS_SECTION_SHORTCUTS = {
  next: ']',
  previous: '[',
} as const

/** Next or previous section id relative to `currentId`, wrapping at the ends. */
export function adjacentSectionId(
  currentId: string | null,
  direction: 'next' | 'previous',
  sections: readonly SettingsSection[] = SETTINGS_SECTIONS
): string | null {
  if (sections.length === 0) return null
  const index = sections.findIndex((s) => s.id === currentId)
  if (index === -1) return sections[0].id
  const step = direction === 'next' ? 1 : -1
  return sections[(index + step + sections.length) % sections.length].id
}
