// The signed-in company's tickets (record 0002: Pinia holds ticket lists), newest first, as
// GET /tickets returns them.
import { ref } from 'vue'
import { defineStore } from 'pinia'

import { apiRequest, type Message, type Ticket, type TicketDetail } from '@/api'

export const useTicketsStore = defineStore('tickets', () => {
  const tickets = ref<Ticket[]>([])

  async function load(): Promise<void> {
    const data = await apiRequest<{ tickets: Ticket[] }>('GET', '/tickets')
    tickets.value = data.tickets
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

  // On sign-out, so the next company to sign in on this tab never sees this one's list.
  function clear(): void {
    tickets.value = []
  }

  return { tickets, load, fetchOne, reply, clear }
})
