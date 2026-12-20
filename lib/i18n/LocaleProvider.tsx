'use client'

import { Fragment, createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  DEFAULT_LOCALE,
  createTranslator,
  resolveLocale,
  type Locale,
  type MessageKey,
  type Translator,
} from '@/lib/i18n'

/**
 * Renders a message whose `{slot}` placeholders are filled with React nodes
 * (links, `<code>`, ...) instead of strings, so translators can reorder them.
 */
export function renderRich(template: string, slots: Record<string, ReactNode>): ReactNode[] {
  return template
    .split(/(\{\w+\})/g)
    .filter((part) => part !== '')
    .map((part, index) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1]
      if (name !== undefined && Object.prototype.hasOwnProperty.call(slots, name)) {
        return <Fragment key={index}>{slots[name]}</Fragment>
      }
      return part
    })
}

export interface LocaleContextValue extends Translator {
  /** Switches locale. Unsupported tags resolve to the default (English). */
  setLocale: (locale: string) => void
  tRich: (key: MessageKey, slots: Record<string, ReactNode>) => ReactNode[]
}

function buildValue(locale: Locale, setLocale: (locale: string) => void): LocaleContextValue {
  const translator = createTranslator(locale)
  return {
    ...translator,
    setLocale,
    tRich: (key, slots) => renderRich(translator.t(key), slots),
  }
}

// Components render in English without a provider, so the provider can be
// adopted route by route without touching component logic.
const LocaleContext = createContext<LocaleContextValue>(buildValue(DEFAULT_LOCALE, () => {}))

interface LocaleProviderProps {
  locale?: string
  children: ReactNode
}

export function LocaleProvider({ locale = DEFAULT_LOCALE, children }: LocaleProviderProps) {
  const [current, setCurrent] = useState<Locale>(() => resolveLocale(locale))

  useEffect(() => {
    setCurrent(resolveLocale(locale))
  }, [locale])

  const value = useMemo(
    () => buildValue(current, (next) => setCurrent(resolveLocale(next))),
    [current],
  )

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}

/** `t(key, params)`, `tn(base, count)`, `tRich(key, slots)` and Intl formatters for the active locale. */
export function useTranslation(): LocaleContextValue {
  return useContext(LocaleContext)
}
