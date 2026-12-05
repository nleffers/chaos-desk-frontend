import type { Person, TicketStatus, User } from '@/api'

// How the screens show a moment in time: the browser's own language and time zone, as a medium
// date with a short time (e.g. "Dec 3, 2026, 2:15 PM").
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

// iso is an API timestamp: ISO 8601, in UTC.
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso))
}

// A ticket's status as the screens show it (API repo api#56), in the order the selects list them.
export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  pending: 'Pending',
  closed: 'Closed',
}

// Someone in the company: their address, with the role when there is one (users have no name).
export function personLabel(person: Person | User): string {
  return 'role' in person ? `${person.email_address} (${person.role})` : person.email_address
}

// A browser's user-agent string as a short label, e.g. "Chrome on macOS" (frontend#36). For display
// only: MDN warns that detecting browsers this way is unreliable, so anything unrecognised is
// "Unknown browser" and the screens show the raw string on hover.
//
// The checks run in MDN's order ("Browser detection using the user agent"): Edge and Opera also
// say Chrome/, and Chrome also says Safari/, so the more specific ones come first. Chrome freezes
// the platform part (always Windows NT 10.0, Intel Mac OS X 10_15_7, Android 10; K), so only the
// operating system's name is shown, never a version or a model. Unverified: Firefox on iPhone's
// FxiOS/ token (MDN gives no example), and whether iPads report themselves as Macs.
const BROWSERS: ReadonlyArray<[string, RegExp]> = [
  ['Edge', /\b(?:Edg|EdgA|EdgiOS)\//],
  ['Opera', /\b(?:OPR|OPT)\//],
  ['Firefox', /\b(?:Firefox|FxiOS)\//],
  ['Chrome', /\b(?:Chrome|CriOS)\//],
  ['Safari', /\bSafari\//],
]

const SYSTEMS: ReadonlyArray<[string, RegExp]> = [
  ['iPhone', /\biPhone\b/],
  ['iPad', /\biPad\b/],
  ['Android', /\bAndroid\b/],
  ['ChromeOS', /\bCrOS\b/],
  ['Windows', /\bWindows\b/],
  ['macOS', /\bMacintosh\b/],
  ['Linux', /\bLinux\b/],
]

export function browserLabel(userAgent: string | null): string {
  if (!userAgent || userAgent.includes('Chromium/')) return 'Unknown browser'
  const browser = BROWSERS.find(([, pattern]) => pattern.test(userAgent))?.[0]
  if (!browser) return 'Unknown browser'
  const system = SYSTEMS.find(([, pattern]) => pattern.test(userAgent))?.[0]
  return system ? `${browser} on ${system}` : browser
}
