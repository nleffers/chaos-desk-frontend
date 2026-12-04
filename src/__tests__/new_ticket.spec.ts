import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'

import { ApiError, apiRequest } from '@/api'
import { routes } from '@/router'
import { useAuthStore } from '@/stores/auth'
import NewTicketView from '@/views/NewTicketView.vue'

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  apiRequest: vi.fn<typeof import('@/api').apiRequest>(),
}))

const request = vi.mocked(apiRequest)
const signedIn = {
  user: { id: 1, email_address: 'ann@acme.test', role: 'admin' as const },
  company: { id: 7, name: 'Acme', handle: 'acme' },
}
const team = [
  { id: 1, email_address: 'ann@acme.test', role: 'admin' as const },
  { id: 2, email_address: 'bob@acme.test', role: 'agent' as const },
]
const created = {
  id: 42,
  subject: 'Your service visit',
  status: 'open' as const,
  created_at: '2026-12-04T09:00:00.000Z',
  customer: { id: 3, name: 'Zoë Customer', email_address: 'zoe@example.test' },
  assignee: null,
  messages: [],
}

// A reply the test hands over when it chooses.
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('the new-ticket form', () => {
  let pinia: Pinia
  let router: Router

  async function mountForm() {
    await router.push('/tickets/new')
    const wrapper = mount(NewTicketView, { global: { plugins: [pinia, router] } })
    await flushPromises()
    return wrapper
  }

  // GET /users answers with the team (or users()), POST /tickets with post().
  function api(options: { post?: () => Promise<unknown>; users?: () => Promise<unknown> } = {}) {
    request.mockImplementation((method, path) => {
      if (path === '/users') {
        return options.users ? options.users() : Promise.resolve({ users: team })
      }
      if (method === 'POST' && path === '/tickets') {
        return options.post ? options.post() : Promise.resolve({ ticket: created })
      }
      // The ticket screen, after going there.
      return Promise.resolve({ ticket: created })
    })
  }

  async function fillIn(wrapper: Awaited<ReturnType<typeof mountForm>>) {
    await wrapper.find('input[name="customer_email_address"]').setValue('zoe@example.test')
    await wrapper.find('input[name="customer_name"]').setValue('Zoë Customer')
    await wrapper.find('input[name="subject"]').setValue('Your service visit')
    await wrapper.find('textarea[name="body"]').setValue("We'll be there on Tuesday.")
  }

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    router = createRouter({ history: createMemoryHistory(), routes })
    request.mockReset()
    useAuthStore().$patch({ user: signedIn.user, company: signedIn.company })
  })

  it('offers "Unassigned" and the team as assignees', async () => {
    api()
    const wrapper = await mountForm()

    const options = wrapper.findAll('select[name="assignee"] option').map((o) => o.text())
    expect(options).toEqual(['Unassigned', 'ann@acme.test (admin)', 'bob@acme.test (agent)'])
    expect((wrapper.find('select[name="assignee"]').element as HTMLSelectElement).value).toBe('')
  })

  it('opens the ticket, unassigned, and goes to it', async () => {
    api()
    const wrapper = await mountForm()
    await fillIn(wrapper)

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(request).toHaveBeenCalledWith('POST', '/tickets', {
      customer_email_address: 'zoe@example.test',
      customer_name: 'Zoë Customer',
      subject: 'Your service visit',
      body: "We'll be there on Tuesday.",
    })
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/tickets/42'))
  })

  it('sends the chosen assignee', async () => {
    api()
    const wrapper = await mountForm()
    await fillIn(wrapper)
    await wrapper.find('select[name="assignee"]').setValue('2')

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(request).toHaveBeenCalledWith(
      'POST',
      '/tickets',
      expect.objectContaining({ assignee_id: 2 }),
    )
  })

  it("shows the API's errors and keeps what was typed", async () => {
    api({
      post: async () => {
        throw new ApiError(422, 'Request failed (status 422)', [
          'Customer email address is invalid',
          "Subject can't be blank",
        ])
      },
    })
    const wrapper = await mountForm()
    await fillIn(wrapper)

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('form [role="alert"]').text()).toBe(
      "Customer email address is invalid Subject can't be blank",
    )
    expect((wrapper.find('input[name="subject"]').element as HTMLInputElement).value).toBe(
      'Your service visit',
    )
    expect(router.currentRoute.value.name).toBe('new-ticket')
  })

  it("can't be sent twice while the first is on its way", async () => {
    const pending = deferred<{ ticket: typeof created }>()
    api({ post: () => pending.promise })
    const wrapper = await mountForm()
    await fillIn(wrapper)

    await wrapper.find('form').trigger('submit')

    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined()
    pending.resolve({ ticket: created })
    await flushPromises()
  })

  it('goes back to sign-in when the session has ended', async () => {
    api({
      post: async () => {
        throw new ApiError(401, 'Not signed in.')
      },
    })
    const wrapper = await mountForm()
    await fillIn(wrapper)

    await wrapper.find('form').trigger('submit')

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
    expect(useAuthStore().signedIn).toBe(false)
  })

  it("still opens an unassigned ticket when the team can't load", async () => {
    api({
      users: async () => {
        throw new ApiError(0, "Can't reach the server. Try again in a moment.")
      },
    })
    const wrapper = await mountForm()

    expect(wrapper.find('[role="alert"]').text()).toContain("Couldn't load the team")
    await fillIn(wrapper)
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(request).toHaveBeenCalledWith(
      'POST',
      '/tickets',
      expect.not.objectContaining({ assignee_id: expect.anything() }),
    )
  })
})
