'use client'

import { useMounted } from '@/components/client-only'
import { APP_TIME_ZONE, formatDateTime } from '@/lib/date-format'

/**
 * Hydration-safe date/number formatting.
 *
 * Dates/times use Europe/Kyiv (GMT+3 with DST) so SSR (UTC servers) and the
 * browser show the same clock. Prefer `formatDateTime` for the app-standard
 * `DD/MM/YY, h:mm AM/PM` string.
 */

const DEFAULT_LOCALE = 'en-GB'
const DEFAULT_TIME_ZONE = APP_TIME_ZONE

type SafeDateProps = {
  date: Date | string | number
  options?: Intl.DateTimeFormatOptions
  locale?: string
  localize?: boolean
  className?: string
}

export function SafeDate({ date, options, locale = DEFAULT_LOCALE, localize = false, className }: SafeDateProps) {
  const mounted = useMounted()
  const d = date instanceof Date ? date : new Date(date)

  // App-standard datetime: 14/09/26, 9:08 AM in Europe/Kyiv
  if (options?.timeStyle && !localize) {
    return (
      <span suppressHydrationWarning className={className}>
        {formatDateTime(d)}
      </span>
    )
  }

  const useLocal = localize && mounted
  const text = (options?.timeStyle ? d.toLocaleString : d.toLocaleDateString).call(
    d,
    useLocal ? undefined : locale,
    {
      timeZone: useLocal ? undefined : DEFAULT_TIME_ZONE,
      ...(options?.timeStyle ? { hour12: true } : {}),
      ...options,
    },
  )
  return (
    <span suppressHydrationWarning className={className}>
      {text}
    </span>
  )
}

export function SafeTime({ date, options, locale = DEFAULT_LOCALE, localize = false, className }: SafeDateProps) {
  const mounted = useMounted()
  const d = date instanceof Date ? date : new Date(date)
  const useLocal = localize && mounted
  const text = (options?.dateStyle ? d.toLocaleString : d.toLocaleTimeString).call(
    d,
    useLocal ? undefined : locale,
    {
      timeZone: useLocal ? undefined : DEFAULT_TIME_ZONE,
      hour12: true,
      ...options,
    },
  )
  return (
    <span suppressHydrationWarning className={className}>
      {text}
    </span>
  )
}

type SafeNumberProps = {
  value: number
  options?: Intl.NumberFormatOptions
  locale?: string
  /** ISO 4217 code, e.g. 'USD' — shorthand for style: 'currency'. */
  currency?: string
  localize?: boolean
  className?: string
}

export function SafeNumber({ value, options, locale = DEFAULT_LOCALE, currency, localize = false, className }: SafeNumberProps) {
  const mounted = useMounted()
  const useLocal = localize && mounted
  const text = value.toLocaleString(useLocal ? undefined : locale, {
    ...(currency ? { style: 'currency' as const, currency } : {}),
    ...options,
  })
  return (
    <span suppressHydrationWarning className={className}>
      {text}
    </span>
  )
}
