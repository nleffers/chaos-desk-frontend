// The signed-in company's tickets (record 0002: Pinia holds ticket lists), newest first, as
// GET /tickets returns them: a page at a time (frontend#48, API repo api#97).
import { ref } from 'vue'
import { defineStore } from 'pinia'

import {
  apiRequest,
  type Message,
  type NewTicket,
  type Ticket,
  type TicketChanges,
  type TicketDetail,
} from '@/api'

// Tickets per page: the API's default, and what the load tests model (API repo api#97). Always
// sent, because the API pages only when asked with limit or before (until API repo api#104).
const PAGE_SIZE = 50

// One page of GET /tickets. next_before is the id to ask with for the next, older page, or null at
// the end. An API without paging ignores limit and sends no next_before, which counts as the end.
interface TicketPage {
  tickets: Ticket[]
  next_before?: number | null
}

export const useTicketsStore = defineStore('tickets', () => {
  const tickets = ref<Ticket[]>([])
  const nextBefore = ref<number | null>(null)
  // Goes up on every load and clear. An answer that left before the latest one is dropped, so a
  // page that arrives after sign-out, or after the list was loaded again, never lands in the list.
  let latestList = 0

  // The newest page, in place of whatever was there.
  async function load(): Promise<void> {
    const list = ++latestList
    const page = await apiRequest<TicketPage>('GET', `/tickets?limit=${PAGE_SIZE}`)
    if (list === latestList) {
      tickets.value = page.tickets
      nextBefore.value = page.next_before ?? null
    }
  }

  // The next page, added below. Nothing to ask for at the end.
  async function loadOlder(): Promise<void> {
    if (nextBefore.value === null) {
      return
    }
    const list = latestList
    const page = await apiRequest<TicketPage>(
      'GET',
      `/tickets?limit=${PAGE_SIZE}&before=${nextBefore.value}`,
    )
    if (list === latestList) {
      tickets.value = [...tickets.value, ...page.tickets]
      nextBefore.value = page.next_before ?? null
    }
  }

  // One ticket with its conversation (GET /tickets/:id). Returned, not kept: only the ticket
  // screen uses it, and it's gone when that screen closes.
  async function fetchOne(id: string): Promise<TicketDetail> {
    const data = await apiRequest<{ ticket: TicketDetail }>('GET', `/tickets/${id}`)
    return data.ticket
  }

  // An agent's reply (POST /tickets/:id/messages): the API saves it and emails it to the customer,
  // then returns it in the same shape as the conversation's messages.
  async function reply(id: string, body: string): Promise<Message> {
    const data = await apiRequest<{ message: Message }>('POST', `/tickets/${id}/messages`, { body })
    return data.message
  }

  // Status and assignee (PATCH /tickets/:id, API repo api#56). Returns the ticket as saved, with its
  // conversation.
  async function update(id: string, changes: TicketChanges): Promise<TicketDetail> {
    const data = await apiRequest<{ ticket: TicketDetail }>('PATCH', `/tickets/${id}`, changes)
    return data.ticket
  }

  // A ticket an agent opens (POST /tickets, API repo api#56). The API emails its first message to
  // the customer and returns the new ticket.
  async function create(fields: NewTicket): Promise<TicketDetail> {
    const data = await apiRequest<{ ticket: TicketDetail }>('POST', '/tickets', fields)
    return data.ticket
  }

  // On sign-out, so the next company to sign in on this tab never sees this one's list.
  function clear(): void {
    latestList++
    tickets.value = []
    nextBefore.value = null
  }

  return { tickets, nextBefore, load, loadOlder, fetchOne, reply, update, create, clear }
})
