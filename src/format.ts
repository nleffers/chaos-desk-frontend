// How the screens show a moment in time: the browser's own language and time zone, as a medium
// date with a short time (e.g. "Dec 3, 2026, 2:15 PM").
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

// iso is an API timestamp: ISO 8601, in UTC.
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso))
}
