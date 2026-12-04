import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'

import { ApiError, apiRequest } from '@/api'
import { routes } from '@/router'
import { useAuthStore } from '@/stores/auth'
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
  { id: 2, subject: 'Password reset', created_at: '2026-12-01T03:40:13.123Z', customer: zoe },
  { id: 1, subject: 'Printer on fire', created_at: '2026-11-30T09:15:00.000Z', customer: zoe },
]

describe('tickets store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    request.mockReset()
  })

  it('loads the list from GET /tickets, and clears it', async () => {
    request.mockResolvedValue({ tickets: twoTickets })
    const tickets = useTicketsStore()

    await tickets.load()

    expect(request).toHaveBeenCalledWith('GET', '/tickets')
    expect(tickets.tickets).toEqual(twoTickets)

    tickets.clear()
    expect(tickets.tickets).toEqual([])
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
    expect(items[0]?.text()).toMatch(/^Password reset · \S/)
    expect(items[0]?.find('time').attributes('datetime')).toBe('2026-12-01T03:40:13.123Z')
    expect(items[0]?.find('time').text()).not.toBe('')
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
      path === '/tickets' ? { tickets: twoTickets } : undefined,
    )
    const wrapper = await mountHome()
    await flushPromises()

    await wrapper.find('header button').trigger('click')

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
    expect(request).toHaveBeenCalledWith('DELETE', '/session')
    expect(useTicketsStore().tickets).toEqual([])
  })
})
