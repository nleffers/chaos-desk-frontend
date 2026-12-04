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
