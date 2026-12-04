import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'

import { ApiError, apiRequest, type TicketDetail } from '@/api'
import { routes } from '@/router'
import { useAuthStore } from '@/stores/auth'
import { useTicketsStore } from '@/stores/tickets'
import TicketView from '@/views/TicketView.vue'

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  apiRequest: vi.fn<typeof import('@/api').apiRequest>(),
}))

const request = vi.mocked(apiRequest)
const signedIn = {
  user: { id: 1, email_address: 'ann@acme.test', role: 'admin' as const },
  company: { id: 7, name: 'Acme', handle: 'acme' },
}
const zoe = { id: 3, name: 'Zoë Customer', email_address: 'zoe@example.test' }
const customerBody = 'Hello,\n\nThe printer is on fire.\n    - 3rd floor'

function ticketDetail(overrides: Partial<TicketDetail> = {}): TicketDetail {
  return {
    id: 7,
    subject: 'Printer on fire',
    created_at: '2026-12-01T09:00:00.000Z',
    customer: zoe,
    messages: [
      {
        id: 11,
        body: customerBody,
        created_at: '2026-12-01T09:00:00.000Z',
        author: { type: 'customer', ...zoe },
      },
      {
        id: 12,
        body: 'On our way.',
        created_at: '2026-12-01T09:05:00.000Z',
        author: { type: 'agent', id: 1, email_address: 'ann@acme.test' },
      },
    ],
    ...overrides,
  }
}

// A reply the test hands over when it chooses, to put two requests in a chosen order.
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('the ticket screen', () => {
  let pinia: Pinia
  let router: Router

  async function mountAt(path: string) {
    await router.push(path)
    return mount(TicketView, { global: { plugins: [pinia, router] } })
  }

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    router = createRouter({ history: createMemoryHistory(), routes })
    request.mockReset()
    useAuthStore().$patch({ user: signedIn.user, company: signedIn.company })
  })

  it('asks the API for the ticket in the address', async () => {
    request.mockResolvedValue({ ticket: ticketDetail() })
    await mountAt('/tickets/7')
    await flushPromises()

    expect(request).toHaveBeenCalledWith('GET', '/tickets/7')
  })

  it('shows Loading… until the ticket arrives', async () => {
    request.mockReturnValue(new Promise(() => {}))
    const wrapper = await mountAt('/tickets/7')

    expect(wrapper.text()).toContain('Loading…')
    expect(wrapper.find('article').exists()).toBe(false)
  })

  it('shows the subject, the customer, and the messages oldest first with their authors', async () => {
    request.mockResolvedValue({ ticket: ticketDetail() })
    const wrapper = await mountAt('/tickets/7')
    await flushPromises()

    expect(wrapper.find('h1').text()).toBe('Printer on fire')
    expect(wrapper.find('article > p').text()).toContain('From Zoë Customer <zoe@example.test>')
    const items = wrapper.findAll('li')
    expect(items).toHaveLength(2)
    expect(items[0]?.find('strong').text()).toBe('Zoë Customer <zoe@example.test>')
    expect(items[1]?.find('strong').text()).toBe('ann@acme.test (agent)')
    // The author and the time stay apart (Vue drops a line break between two elements).
    expect(items[1]?.find('p').text()).toMatch(/^ann@acme\.test \(agent\) · \S/)
    expect(items[1]?.find('.body').text()).toBe('On our way.')
    expect(items[0]?.find('time').attributes('datetime')).toBe('2026-12-01T09:00:00.000Z')
    expect(items[0]?.find('time').text()).not.toBe('')
  })

  it('keeps the line breaks and indentation of a message', async () => {
    request.mockResolvedValue({ ticket: ticketDetail() })
    const wrapper = await mountAt('/tickets/7')
    await flushPromises()

    expect(wrapper.find('li .body').element.textContent).toBe(customerBody)
  })

  it('shows only the email address for a customer without a name', async () => {
    const nameless = { ...zoe, name: null }
    request.mockResolvedValue({
      ticket: ticketDetail({
        customer: nameless,
        messages: [
          {
            id: 11,
            body: 'Hi',
            created_at: '2026-12-01T09:00:00.000Z',
            author: { type: 'customer', ...nameless },
          },
        ],
      }),
    })
    const wrapper = await mountAt('/tickets/7')
    await flushPromises()

    expect(wrapper.find('article > p').text()).toContain('From zoe@example.test,')
    expect(wrapper.find('li strong').text()).toBe('zoe@example.test')
  })

  it('shows HTML in a message as text, never as markup', async () => {
    const body = '<b>Not bold</b> & <img src="x" onerror="alert(1)">'
    request.mockResolvedValue({
      ticket: ticketDetail({
        messages: [
          {
            id: 11,
            body,
            created_at: '2026-12-01T09:00:00.000Z',
            author: { type: 'customer', ...zoe },
          },
        ],
      }),
    })
    const wrapper = await mountAt('/tickets/7')
    await flushPromises()

    const shown = wrapper.find('li .body')
    expect(shown.element.textContent).toBe(body)
    expect(shown.find('b').exists()).toBe(false)
    expect(shown.find('img').exists()).toBe(false)
  })

  it('says when there are no messages yet', async () => {
    request.mockResolvedValue({ ticket: ticketDetail({ messages: [] }) })
    const wrapper = await mountAt('/tickets/7')
    await flushPromises()

    expect(wrapper.find('section').text()).toContain('No messages yet.')
    expect(wrapper.find('ol').exists()).toBe(false)
  })

  it("shows the API's message for a ticket that doesn't exist, with the way back", async () => {
    request.mockRejectedValue(new ApiError(404, "That ticket doesn't exist."))
    const wrapper = await mountAt('/tickets/7')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toBe("That ticket doesn't exist.")
    expect(wrapper.find('article').exists()).toBe(false)
    expect(wrapper.find('a').attributes('href')).toBe('/')
  })

  it("shows the API's message when the API can't be reached", async () => {
    request.mockRejectedValue(new ApiError(0, "Can't reach the server. Try again in a moment."))
    const wrapper = await mountAt('/tickets/7')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toBe(
      "Can't reach the server. Try again in a moment.",
    )
  })

  it('goes back to sign-in when the session has ended', async () => {
    useTicketsStore().$patch({
      tickets: [
        {
          id: 7,
          subject: 'Printer on fire',
          created_at: '2026-12-01T09:00:00.000Z',
          customer: zoe,
        },
      ],
    })
    request.mockRejectedValue(new ApiError(401, 'Not signed in.'))
    await mountAt('/tickets/7')

    // /sign-in's screen loads on demand, so the navigation can take more than one tick.
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
    expect(useAuthStore().signedIn).toBe(false)
    expect(useTicketsStore().tickets).toEqual([])
  })

  it('loads the new ticket when the id changes, and ignores a late answer for the old one', async () => {
    const seven = deferred<{ ticket: TicketDetail }>()
    const eight = deferred<{ ticket: TicketDetail }>()
    request.mockImplementation((_method, path) =>
      path === '/tickets/7' ? seven.promise : eight.promise,
    )
    const wrapper = await mountAt('/tickets/7')

    await router.push('/tickets/8')
    eight.resolve({ ticket: ticketDetail({ id: 8, subject: 'Ticket eight' }) })
    await flushPromises()
    seven.resolve({ ticket: ticketDetail({ id: 7, subject: 'Ticket seven' }) })
    await flushPromises()

    expect(request).toHaveBeenCalledWith('GET', '/tickets/8')
    expect(wrapper.find('h1').text()).toBe('Ticket eight')
  })
})
