import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'

import { ApiError, apiRequest } from '@/api'
import { routes } from '@/router'
import { useAuthStore } from '@/stores/auth'
import { usePeopleStore } from '@/stores/people'
import { useTicketsStore } from '@/stores/tickets'
import HomeView from '@/views/HomeView.vue'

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
const twoTickets = [
  {
    id: 2,
    subject: 'Password reset',
    status: 'pending' as const,
    created_at: '2026-12-01T03:40:13.123Z',
    customer: zoe,
    assignee: { id: 1, email_address: 'ann@acme.test' },
  },
  {
    id: 1,
    subject: 'Printer on fire',
    status: 'open' as const,
    created_at: '2026-11-30T09:15:00.000Z',
    customer: zoe,
    assignee: null,
  },
]
// On the second page, older than both.
const olderTicket = {
  id: 0,
  subject: 'Lost my login',
  status: 'closed' as const,
  created_at: '2026-11-29T12:00:00.000Z',
  customer: zoe,
  assignee: null,
}

// A promise the test settles when it chooses, to answer a request after something else happened.
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

describe('tickets store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    request.mockReset()
  })

  it('loads the newest page from GET /tickets?limit=50, and clears it', async () => {
    request.mockResolvedValue({ tickets: twoTickets, next_before: 1 })
    const tickets = useTicketsStore()

    await tickets.load()

    expect(request).toHaveBeenCalledWith('GET', '/tickets?limit=50')
    expect(tickets.tickets).toEqual(twoTickets)
    expect(tickets.nextBefore).toBe(1)

    tickets.clear()
    expect(tickets.tickets).toEqual([])
    expect(tickets.nextBefore).toBeNull()
  })

  it('adds the next, older page below, until the API says it was the last', async () => {
    const tickets = useTicketsStore()
    request.mockResolvedValueOnce({ tickets: twoTickets, next_before: 1 })
    await tickets.load()

    request.mockResolvedValueOnce({ tickets: [olderTicket], next_before: null })
    await tickets.loadOlder()

    expect(request).toHaveBeenLastCalledWith('GET', '/tickets?limit=50&before=1')
    expect(tickets.tickets).toEqual([...twoTickets, olderTicket])
    expect(tickets.nextBefore).toBeNull()

    await tickets.loadOlder()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('treats an answer without next_before as the end, as from an API without paging', async () => {
    request.mockResolvedValue({ tickets: twoTickets })
    const tickets = useTicketsStore()

    await tickets.load()

    expect(tickets.nextBefore).toBeNull()
  })

  it('drops a page that arrives after the list was cleared', async () => {
    const tickets = useTicketsStore()
    request.mockResolvedValueOnce({ tickets: twoTickets, next_before: 1 })
    await tickets.load()
    const older = deferred<unknown>()
    request.mockReturnValueOnce(older.promise)

    const loading = tickets.loadOlder()
    tickets.clear()
    older.resolve({ tickets: [olderTicket], next_before: null })
    await loading

    expect(tickets.tickets).toEqual([])
    expect(tickets.nextBefore).toBeNull()
  })

  it('drops a first page that arrives after a newer load', async () => {
    const tickets = useTicketsStore()
    const first = deferred<unknown>()
    request.mockReturnValueOnce(first.promise)
    request.mockResolvedValueOnce({ tickets: [olderTicket], next_before: null })

    const stale = tickets.load()
    await tickets.load()
    first.resolve({ tickets: twoTickets, next_before: 1 })
    await stale

    expect(tickets.tickets).toEqual([olderTicket])
    expect(tickets.nextBefore).toBeNull()
  })

  it('fetches one ticket from GET /tickets/:id without keeping it', async () => {
    const detail = { ...twoTickets[1], messages: [] }
    request.mockResolvedValue({ ticket: detail })
    const tickets = useTicketsStore()

    expect(await tickets.fetchOne('1')).toEqual(detail)
    expect(request).toHaveBeenCalledWith('GET', '/tickets/1')
    expect(tickets.tickets).toEqual([])
  })

  it('posts a reply to POST /tickets/:id/messages and returns the saved message', async () => {
    const message = {
      id: 12,
      body: 'On our way.',
      created_at: '2026-12-04T09:00:00.000Z',
      author: { type: 'agent' as const, id: 1, email_address: 'ann@acme.test' },
    }
    request.mockResolvedValue({ message })

    expect(await useTicketsStore().reply('1', 'On our way.')).toEqual(message)
    expect(request).toHaveBeenCalledWith('POST', '/tickets/1/messages', { body: 'On our way.' })
  })

  it('changes a ticket with PATCH /tickets/:id and returns it as saved', async () => {
    const saved = { ...twoTickets[1], status: 'closed', messages: [] }
    request.mockResolvedValue({ ticket: saved })

    expect(await useTicketsStore().update('1', { status: 'closed' })).toEqual(saved)
    expect(request).toHaveBeenCalledWith('PATCH', '/tickets/1', { status: 'closed' })
  })

  it('opens a ticket with POST /tickets and returns it', async () => {
    const created = { ...twoTickets[1], id: 3, messages: [] }
    request.mockResolvedValue({ ticket: created })
    const fields = {
      customer_email_address: 'zoe@example.test',
      customer_name: '',
      subject: 'Visit',
      body: 'Tuesday',
    }

    expect(await useTicketsStore().create(fields)).toEqual(created)
    expect(request).toHaveBeenCalledWith('POST', '/tickets', fields)
  })

  it("fetches the company's people from GET /users without keeping them", async () => {
    const users = [{ id: 1, email_address: 'ann@acme.test', role: 'admin' }]
    request.mockResolvedValue({ users })

    expect(await usePeopleStore().fetchAll()).toEqual(users)
    expect(request).toHaveBeenCalledWith('GET', '/users')
  })
})

describe('the ticket list screen', () => {
  let pinia: Pinia
  let router: Router

  async function mountHome() {
    await router.push('/')
    return mount(HomeView, { global: { plugins: [pinia, router] } })
  }

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    router = createRouter({ history: createMemoryHistory(), routes })
    request.mockReset()
    useAuthStore().$patch({ user: signedIn.user, company: signedIn.company })
  })

  it('shows Loading… until the list arrives', async () => {
    request.mockReturnValue(new Promise(() => {}))
    const wrapper = await mountHome()

    expect(wrapper.find('section').text()).toContain('Loading…')
  })

  it('shows the empty state when there are no tickets', async () => {
    request.mockResolvedValue({ tickets: [] })
    const wrapper = await mountHome()
    await flushPromises()

    expect(wrapper.find('section').text()).toContain('No tickets yet.')
    expect(wrapper.find('ul').exists()).toBe(false)
  })

  it('lists the tickets in the order the API gives, with when each was opened', async () => {
    request.mockResolvedValue({ tickets: twoTickets })
    const wrapper = await mountHome()
    await flushPromises()

    const items = wrapper.findAll('li')
    expect(items).toHaveLength(2)
    expect(items[0]?.text()).toContain('Password reset')
    expect(items[1]?.text()).toContain('Printer on fire')
    // The subject and the time stay apart (Vue drops a line break between two elements).
    expect(items[0]?.text()).toMatch(/^Password reset · Pending · ann@acme\.test · \S/)
    expect(items[1]?.text()).toMatch(/^Printer on fire · Open · Unassigned · \S/)
    expect(items[0]?.find('time').attributes('datetime')).toBe('2026-12-01T03:40:13.123Z')
    expect(items[0]?.find('time').text()).not.toBe('')
  })

  it('links to the new-ticket form', async () => {
    request.mockResolvedValue({ tickets: [] })
    const wrapper = await mountHome()
    await flushPromises()

    const link = wrapper.findAll('a').find((a) => a.text() === 'New ticket')
    expect(link?.attributes('href')).toBe('/tickets/new')
  })

  it('links to the team page', async () => {
    request.mockResolvedValue({ tickets: [] })
    const wrapper = await mountHome()
    await flushPromises()

    const link = wrapper.findAll('a').find((a) => a.text() === 'Team')
    expect(link?.attributes('href')).toBe('/team')
  })

  it('links each ticket to its own screen', async () => {
    request.mockResolvedValue({ tickets: twoTickets })
    const wrapper = await mountHome()
    await flushPromises()

    const links = wrapper.findAll('li a')
    expect(links.map((link) => link.text())).toEqual(['Password reset', 'Printer on fire'])
    expect(links.map((link) => link.attributes('href'))).toEqual(['/tickets/2', '/tickets/1'])
  })

  it("shows the API's message when the list can't be loaded", async () => {
    request.mockRejectedValue(new ApiError(0, "Can't reach the server. Try again in a moment."))
    const wrapper = await mountHome()
    await flushPromises()

    expect(wrapper.find('section [role="alert"]').text()).toBe(
      "Can't reach the server. Try again in a moment.",
    )
  })

  it('goes back to sign-in when the session has ended', async () => {
    useTicketsStore().$patch({ tickets: twoTickets })
    request.mockRejectedValue(new ApiError(401, 'Not signed in.'))
    await mountHome()

    // /sign-in's screen loads on demand, so the navigation can take more than one tick.
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
    expect(useAuthStore().signedIn).toBe(false)
    expect(useTicketsStore().tickets).toEqual([])
  })

  it("clears the list on sign-out, so the next company never sees this one's", async () => {
    request.mockImplementation(async (_method, path) =>
      path === '/tickets?limit=50' ? { tickets: twoTickets } : undefined,
    )
    const wrapper = await mountHome()
    await flushPromises()

    await wrapper.find('header button').trigger('click')

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
    expect(request).toHaveBeenCalledWith('DELETE', '/session')
    expect(useTicketsStore().tickets).toEqual([])
  })

  // frontend#48: older tickets a page at a time.
  describe('Load older tickets', () => {
    const olderButton = (wrapper: Awaited<ReturnType<typeof mountHome>>) =>
      wrapper.findAll('section button').find((button) => button.text() === 'Load older tickets')

    it('is offered only while older tickets exist', async () => {
      request.mockResolvedValue({ tickets: twoTickets, next_before: 1 })
      const offered = await mountHome()
      await flushPromises()
      expect(olderButton(offered)?.exists()).toBe(true)

      request.mockResolvedValue({ tickets: twoTickets, next_before: null })
      const atTheEnd = await mountHome()
      await flushPromises()
      expect(atTheEnd.find('section button').exists()).toBe(false)
    })

    it('adds the next page below the list, then goes away at the end', async () => {
      request.mockResolvedValueOnce({ tickets: twoTickets, next_before: 1 })
      request.mockResolvedValueOnce({ tickets: [olderTicket], next_before: null })
      const wrapper = await mountHome()
      await flushPromises()

      await olderButton(wrapper)!.trigger('click')
      await flushPromises()

      expect(request).toHaveBeenLastCalledWith('GET', '/tickets?limit=50&before=1')
      expect(wrapper.findAll('li a').map((link) => link.text())).toEqual([
        'Password reset',
        'Printer on fire',
        'Lost my login',
      ])
      expect(wrapper.find('section button').exists()).toBe(false)
    })

    it('is disabled and says Loading… while the page is on its way', async () => {
      request.mockResolvedValueOnce({ tickets: twoTickets, next_before: 1 })
      request.mockReturnValueOnce(new Promise(() => {}))
      const wrapper = await mountHome()
      await flushPromises()

      await olderButton(wrapper)!.trigger('click')

      const button = wrapper.find('section button')
      expect(button.text()).toBe('Loading…')
      expect(button.attributes('disabled')).toBeDefined()
    })

    it("keeps the list and shows the API's message when a page can't be loaded", async () => {
      request.mockResolvedValueOnce({ tickets: twoTickets, next_before: 1 })
      request.mockRejectedValueOnce(
        new ApiError(0, "Can't reach the server. Try again in a moment."),
      )
      const wrapper = await mountHome()
      await flushPromises()

      await olderButton(wrapper)!.trigger('click')
      await flushPromises()

      expect(wrapper.findAll('li')).toHaveLength(2)
      expect(wrapper.find('section [role="alert"]').text()).toBe(
        "Can't reach the server. Try again in a moment.",
      )
      expect(olderButton(wrapper)?.attributes('disabled')).toBeUndefined()
    })

    it('goes back to sign-in when the session has ended', async () => {
      request.mockResolvedValueOnce({ tickets: twoTickets, next_before: 1 })
      request.mockRejectedValueOnce(new ApiError(401, 'Not signed in.'))
      const wrapper = await mountHome()
      await flushPromises()

      await olderButton(wrapper)!.trigger('click')

      await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
      expect(useAuthStore().signedIn).toBe(false)
      expect(useTicketsStore().tickets).toEqual([])
    })
  })
})
