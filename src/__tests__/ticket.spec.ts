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
    status: 'open',
    customer: zoe,
    assignee: null,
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

    expect(wrapper.find('section[aria-labelledby="conversation-heading"]').text()).toContain(
      'No messages yet.',
    )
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
          status: 'open',
          created_at: '2026-12-01T09:00:00.000Z',
          customer: zoe,
          assignee: null,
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

  describe('the reply form', () => {
    const sentReply = {
      id: 13,
      body: 'Fire is out.',
      created_at: '2026-12-01T09:30:00.000Z',
      author: { type: 'agent' as const, id: 1, email_address: 'ann@acme.test' },
    }

    // GET answers with the ticket; POST with whatever the test gives.
    function answer(post: () => Promise<unknown>, detail: TicketDetail = ticketDetail()) {
      request.mockImplementation((method) =>
        method === 'POST' ? post() : Promise.resolve({ ticket: detail }),
      )
    }

    async function typeAndSend(
      wrapper: Awaited<ReturnType<typeof mountAt>>,
      text = 'Fire is out.',
    ) {
      await wrapper.find('textarea').setValue(text)
      await wrapper.find('form').trigger('submit')
    }

    it('sends the reply for this ticket', async () => {
      answer(async () => ({ message: sentReply }))
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await typeAndSend(wrapper)
      await flushPromises()

      expect(request).toHaveBeenCalledWith('POST', '/tickets/7/messages', { body: 'Fire is out.' })
    })

    it('adds the sent reply to the conversation, empties the box and says so', async () => {
      answer(async () => ({ message: sentReply }))
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await typeAndSend(wrapper)
      await flushPromises()

      const items = wrapper.findAll('li')
      expect(items).toHaveLength(3)
      expect(items[2]?.find('strong').text()).toBe('ann@acme.test (agent)')
      expect(items[2]?.find('.body').text()).toBe('Fire is out.')
      expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('')
      expect(wrapper.find('[role="status"]').text()).toBe('Reply sent.')
    })

    it('offers the form on a ticket with no messages, and the reply replaces "No messages yet."', async () => {
      answer(async () => ({ message: sentReply }), ticketDetail({ messages: [] }))
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()
      expect(wrapper.text()).toContain('No messages yet.')

      await typeAndSend(wrapper)
      await flushPromises()

      expect(wrapper.text()).not.toContain('No messages yet.')
      expect(wrapper.findAll('li')).toHaveLength(1)
    })

    it("can't be sent twice while the first is on its way", async () => {
      const pending = deferred<{ message: typeof sentReply }>()
      answer(() => pending.promise)
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await typeAndSend(wrapper)

      expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined()
      pending.resolve({ message: sentReply })
      await flushPromises()
      expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
    })

    it("shows the API's message and keeps the text when the reply is refused", async () => {
      answer(async () => {
        throw new ApiError(422, 'Request failed (status 422)', ["Body can't be blank"])
      })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await typeAndSend(wrapper, '   ')
      await flushPromises()

      expect(wrapper.find('form [role="alert"]').text()).toBe("Body can't be blank")
      expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('   ')
      expect(wrapper.findAll('li')).toHaveLength(2)
      expect(wrapper.find('[role="status"]').exists()).toBe(false)
    })

    it("shows the API's message when the API can't be reached", async () => {
      answer(async () => {
        throw new ApiError(0, "Can't reach the server. Try again in a moment.")
      })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await typeAndSend(wrapper)
      await flushPromises()

      expect(wrapper.find('form [role="alert"]').text()).toBe(
        "Can't reach the server. Try again in a moment.",
      )
      expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('Fire is out.')
    })

    it('goes back to sign-in when the session has ended', async () => {
      answer(async () => {
        throw new ApiError(401, 'Not signed in.')
      })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await typeAndSend(wrapper)

      await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
      expect(useAuthStore().signedIn).toBe(false)
    })

    it('clears the box for the next ticket, and keeps a late reply off it', async () => {
      const pending = deferred<{ message: typeof sentReply }>()
      request.mockImplementation((method, path) => {
        if (method === 'POST') return pending.promise
        const id = path === '/tickets/8' ? 8 : 7
        return Promise.resolve({ ticket: ticketDetail({ id, subject: `Ticket ${id}` }) })
      })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await typeAndSend(wrapper, 'For ticket 7')
      await router.push('/tickets/8')
      await flushPromises()
      pending.resolve({ message: sentReply })
      await flushPromises()

      expect(wrapper.find('h1').text()).toBe('Ticket 8')
      expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('')
      expect(wrapper.findAll('li')).toHaveLength(2)
      expect(wrapper.text()).not.toContain('Fire is out.')
      expect(wrapper.find('[role="status"]').exists()).toBe(false)
    })
  })

  describe('status and assignee', () => {
    const team = [
      { id: 1, email_address: 'ann@acme.test', role: 'admin' as const },
      { id: 2, email_address: 'bob@acme.test', role: 'agent' as const },
    ]

    // GET /users answers with the team (or users()), PATCH with patch(), any other GET with the
    // ticket.
    function api(
      options: {
        detail?: TicketDetail
        patch?: (body: unknown) => Promise<unknown>
        users?: () => Promise<unknown>
      } = {},
    ) {
      request.mockImplementation((method, path, body) => {
        if (method === 'PATCH') {
          return options.patch
            ? options.patch(body)
            : Promise.reject(new Error('no PATCH expected'))
        }
        if (path === '/users') {
          return options.users ? options.users() : Promise.resolve({ users: team })
        }
        return Promise.resolve({ ticket: options.detail ?? ticketDetail() })
      })
    }

    function selectValue(wrapper: Awaited<ReturnType<typeof mountAt>>, name: string): string {
      return (wrapper.find(`select[name="${name}"]`).element as HTMLSelectElement).value
    }

    it('shows the saved status and assignee, with the team to choose from', async () => {
      api({
        detail: ticketDetail({
          status: 'pending',
          assignee: { id: 2, email_address: 'bob@acme.test' },
        }),
      })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      expect(selectValue(wrapper, 'status')).toBe('pending')
      expect(selectValue(wrapper, 'assignee')).toBe('2')
      const options = wrapper.findAll('select[name="assignee"] option').map((o) => o.text())
      expect(options).toEqual(['Unassigned', 'ann@acme.test (admin)', 'bob@acme.test (agent)'])
    })

    it('saves a new status at once, sending only the status', async () => {
      api({ patch: async () => ({ ticket: ticketDetail({ status: 'closed' }) }) })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await wrapper.find('select[name="status"]').setValue('closed')
      await flushPromises()

      expect(request).toHaveBeenCalledWith('PATCH', '/tickets/7', { status: 'closed' })
      expect(selectValue(wrapper, 'status')).toBe('closed')
      expect(wrapper.find('[role="status"]').text()).toBe('Saved.')
    })

    it('assigns someone, and unassigns with null', async () => {
      let saved = ticketDetail()
      api({
        patch: async (body) => {
          const id = (body as { assignee_id: number | null }).assignee_id
          saved = ticketDetail({
            assignee: id === null ? null : { id, email_address: 'bob@acme.test' },
          })
          return { ticket: saved }
        },
      })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await wrapper.find('select[name="assignee"]').setValue('2')
      await flushPromises()
      expect(request).toHaveBeenCalledWith('PATCH', '/tickets/7', { assignee_id: 2 })
      expect(selectValue(wrapper, 'assignee')).toBe('2')

      await wrapper.find('select[name="assignee"]').setValue('')
      await flushPromises()
      expect(request).toHaveBeenCalledWith('PATCH', '/tickets/7', { assignee_id: null })
      expect(selectValue(wrapper, 'assignee')).toBe('')
    })

    it('holds both selects while a change is saving', async () => {
      const pending = deferred<{ ticket: TicketDetail }>()
      api({ patch: () => pending.promise })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await wrapper.find('select[name="status"]').setValue('pending')

      expect(wrapper.find('select[name="status"]').attributes('disabled')).toBeDefined()
      expect(wrapper.find('select[name="assignee"]').attributes('disabled')).toBeDefined()
      pending.resolve({ ticket: ticketDetail({ status: 'pending' }) })
      await flushPromises()
      expect(wrapper.find('select[name="status"]').attributes('disabled')).toBeUndefined()
    })

    it("puts the saved value back and shows the API's message when a change is refused", async () => {
      api({
        patch: async () => {
          throw new ApiError(422, 'Request failed (status 422)', [
            'Assignee must be someone in your company',
          ])
        },
      })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await wrapper.find('select[name="assignee"]').setValue('2')
      await flushPromises()

      expect(selectValue(wrapper, 'assignee')).toBe('')
      expect(wrapper.find('section[aria-label="Status and assignee"] [role="alert"]').text()).toBe(
        'Assignee must be someone in your company',
      )
      expect(wrapper.find('[role="status"]').exists()).toBe(false)
    })

    it('goes back to sign-in when the session has ended', async () => {
      api({
        patch: async () => {
          throw new ApiError(401, 'Not signed in.')
        },
      })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await wrapper.find('select[name="status"]').setValue('closed')

      await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
    })

    it("shows the assignee as text when the team can't load, and status still works", async () => {
      api({
        detail: ticketDetail({ assignee: { id: 1, email_address: 'ann@acme.test' } }),
        users: async () => {
          throw new ApiError(0, "Can't reach the server. Try again in a moment.")
        },
        patch: async () => ({ ticket: ticketDetail({ status: 'closed' }) }),
      })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      expect(wrapper.find('select[name="assignee"]').exists()).toBe(false)
      const section = wrapper.find('section[aria-label="Status and assignee"]')
      expect(section.text()).toContain('Assignee: ann@acme.test')
      expect(section.find('[role="alert"]').text()).toContain("Can't reach the server.")

      await wrapper.find('select[name="status"]').setValue('closed')
      await flushPromises()
      expect(selectValue(wrapper, 'status')).toBe('closed')
    })

    it('ignores a change that finishes after moving to another ticket', async () => {
      const pending = deferred<{ ticket: TicketDetail }>()
      request.mockImplementation((method, path) => {
        if (method === 'PATCH') return pending.promise
        if (path === '/users') return Promise.resolve({ users: team })
        const id = path === '/tickets/8' ? 8 : 7
        return Promise.resolve({ ticket: ticketDetail({ id, subject: `Ticket ${id}` }) })
      })
      const wrapper = await mountAt('/tickets/7')
      await flushPromises()

      await wrapper.find('select[name="status"]').setValue('closed')
      await router.push('/tickets/8')
      await flushPromises()
      pending.resolve({ ticket: ticketDetail({ id: 7, status: 'closed' }) })
      await flushPromises()

      expect(wrapper.find('h1').text()).toBe('Ticket 8')
      expect(selectValue(wrapper, 'status')).toBe('open')
      expect(wrapper.find('[role="status"]').exists()).toBe(false)
    })
  })
})
