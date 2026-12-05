// Every API call goes through here (record 0002): the apiUrl from config.json in front of the
// path, and credentials: 'include' so the browser sends and stores the __Host-session cookie
// across origins (API repo records 0004 and 0005).
import { getConfig } from '@/config'

export type Role = 'admin' | 'agent'

export interface User {
  id: number
  email_address: string
  role: Role
  // When an admin deactivated them (API repo api#59), or null. The people endpoints send it;
  // GET /session doesn't, so it's optional.
  deactivated_at?: string | null
}

// A pending invitation (API repo api#57): someone invited who hasn't set a password yet.
// invitation_sent_at is ISO 8601, in UTC, and changes on every resend.
export interface Invitation {
  id: number
  email_address: string
  role: Role
  invitation_sent_at: string
}

export interface Company {
  id: number
  name: string
  // The company's mail handle (API repo api#50).
  handle: string
}

// One of a user's signed-in sessions, as an admin sees it (API repo api#60). user_agent is the raw
// string the browser sent (format.ts turns it into a label); current marks the session making the
// request.
export interface UserSession {
  id: number
  ip_address: string | null
  user_agent: string | null
  created_at: string
  last_seen_at: string
  current: boolean
}

// What GET /session, POST /session and POST /registration return.
export interface SignedIn {
  user: User
  company: Company
}

// The person who emailed the company. name is null when their email gave none.
export interface Customer {
  id: number
  name: string | null
  email_address: string
}

// Someone in the company, as an assignee (API repo api#56). Users have no name.
export interface Person {
  id: number
  email_address: string
}

// A ticket's status (API repo api#56). New tickets are open; a customer's answer reopens one.
export type TicketStatus = 'open' | 'pending' | 'closed'

// One entry from GET /tickets. created_at is ISO 8601, in UTC. assignee is null when nobody is.
export interface Ticket {
  id: number
  subject: string
  status: TicketStatus
  created_at: string
  customer: Customer
  assignee: Person | null
}

// What PATCH /tickets/:id changes: only the keys given. assignee_id: null unassigns.
export interface TicketChanges {
  status?: TicketStatus
  assignee_id?: number | null
}

// What POST /tickets takes. assignee_id is left out to leave the ticket unassigned.
export interface NewTicket {
  customer_email_address: string
  customer_name: string
  subject: string
  body: string
  assignee_id?: number
}

// Who wrote a message: the customer, or an agent (users have no name, so only the address).
export type MessageAuthor =
  ({ type: 'customer' } & Customer) | { type: 'agent'; id: number; email_address: string }

// One message in a conversation. body is plain text, and may contain characters like < and &.
export interface Message {
  id: number
  body: string
  created_at: string
  author: MessageAuthor
}

// What GET /tickets/:id returns: the ticket with its messages, oldest first.
export interface TicketDetail extends Ticket {
  messages: Message[]
}

// A failed call. status is the HTTP status, or 0 when the API couldn't be reached. message is the
// API's own message ({"error": "…"}); details holds an invalid sign-up's list ({"errors": […]}).
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: readonly string[] = [],
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'ApiError'
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'

export async function apiRequest<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'include' }
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(body)
  }

  let response: Response
  try {
    response = await fetch(getConfig().apiUrl + path, init)
  } catch (error) {
    throw new ApiError(0, "Can't reach the server. Try again in a moment.", [], { cause: error })
  }

  const data = await readJson(response)
  if (!response.ok) {
    throw errorFrom(response.status, data)
  }
  return data as T
}

// The text a screen shows for a failed call.
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.details.length > 0 ? error.details.join(' ') : error.message
  }
  return 'Something went wrong. Try again.'
}

// 204 No Content and empty bodies give undefined. A body that isn't JSON counts as empty: the
// status code still says what happened.
async function readJson(response: Response): Promise<unknown> {
  const text = await response.text()
  if (text === '') {
    return undefined
  }
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function errorFrom(status: number, data: unknown): ApiError {
  const fields = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {}
  const details = Array.isArray(fields.errors)
    ? fields.errors.filter((item): item is string => typeof item === 'string')
    : []
  const message =
    typeof fields.error === 'string' ? fields.error : `Request failed (status ${status})`
  return new ApiError(status, message, details)
}
