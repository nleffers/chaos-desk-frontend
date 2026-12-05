import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'

import { ApiError, apiRequest, type User } from '@/api'
import { routes } from '@/router'
import { useAuthStore } from '@/stores/auth'
import { usePeopleStore } from '@/stores/people'
import TeamView from '@/views/TeamView.vue'

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  apiRequest: vi.fn<typeof import('@/api').apiRequest>(),
}))

// Role changes, deactivation and reactivation on the team page (frontend#35, API repo api#59).
const request = vi.mocked(apiRequest)
const company = { id: 7, name: 'Acme', handle: 'acme' }
const ann: User = { id: 1, email_address: 'ann@acme.test', role: 'admin', deactivated_at: null }
const bob: User = { id: 2, email_address: 'bob@acme.test', role: 'agent', deactivated_at: null }
const dee: User = {
  id: 4,
  email_address: 'dee@acme.test',
  role: 'agent',
  deactivated_at: '2026-12-03T09:00:00.000Z',
}
const LAST_ADMIN = 'A company needs at least one active admin.'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

type Handler = (body: unknown) => Promise<unknown>

describe('changing people on the team page', () => {
  let pinia: Pinia
  let router: Router

  function api(handlers: Record<string, Handler> = {}) {
    request.mockImplementation((method, path, body) => {
      const handler = handlers[`${method} ${path}`]
      if (handler) return handler(body)
      if (method === 'GET' && path === '/users') return Promise.resolve({ users: [ann, bob] })
      if (method === 'GET' && path === '/users?deactivated=1')
        return Promise.resolve({ users: [dee] })
      if (method === 'GET' && path === '/invitations') return Promise.resolve({ invitations: [] })
      return Promise.reject(new Error(`unexpected ${method} ${path}`))
    })
  }

  async function mountTeam(user: User = ann) {
    useAuthStore().$patch({ user, company })
    await router.push('/team')
    const wrapper = mount(TeamView, { global: { plugins: [pinia, router] } })
    await flushPromises()
    return wrapper
  }

  type Wrapper = Awaited<ReturnType<typeof mountTeam>>
  const section = (w: Wrapper, heading: string) => w.find(`section[aria-labelledby="${heading}"]`)
  const people = (w: Wrapper) => section(w, 'people-heading').findAll('li')
  const roleSelect = (w: Wrapper, email: string) => w.find(`select[aria-label="Role for ${email}"]`)
  function button(w: Wrapper, heading: string, email: string, label: string) {
    const row = section(w, heading)
      .findAll('li')
      .find((li) => li.text().startsWith(email))
    const found = row?.findAll('button').find((b) => b.text() === label)
    if (!found) throw new Error(`no ${label} for ${email}`)
    return found
  }

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    router = createRouter({ history: createMemoryHistory(), routes })
    request.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('gives an admin a role select and Deactivate per person, and lists the deactivated', async () => {
    api()
    const wrapper = await mountTeam()

    expect(people(wrapper).map((li) => li.text().split(' · ')[0])).toEqual([
      'ann@acme.test',
      'bob@acme.test',
    ])
    expect((roleSelect(wrapper, 'bob@acme.test').element as HTMLSelectElement).value).toBe('agent')
    expect(section(wrapper, 'deactivated-heading').find('li').text()).toMatch(
      /^dee@acme\.test \(agent\) · deactivated \S.* · Reactivate$/,
    )
  })

  it('gives an agent the plain list, and never asks for the deactivated people', async () => {
    api()
    const wrapper = await mountTeam(bob)

    expect(people(wrapper).map((li) => li.text())).toEqual([
      'ann@acme.test (admin)',
      'bob@acme.test (agent)',
    ])
    expect(wrapper.find('select').exists()).toBe(false)
    expect(section(wrapper, 'deactivated-heading').exists()).toBe(false)
    expect(request).not.toHaveBeenCalledWith('GET', '/users?deactivated=1')
  })

  it('changes a role and says so', async () => {
    api({ 'PATCH /users/2': async () => ({ user: { ...bob, role: 'admin' } }) })
    const wrapper = await mountTeam()

    await roleSelect(wrapper, 'bob@acme.test').setValue('admin')
    await flushPromises()

    expect(request).toHaveBeenCalledWith('PATCH', '/users/2', { role: 'admin' })
    expect(wrapper.find('[role="status"]').text()).toBe('bob@acme.test is now an admin.')
    expect((roleSelect(wrapper, 'bob@acme.test').element as HTMLSelectElement).value).toBe('admin')
  })

  it("shows the API's last-admin refusal, and the select goes back", async () => {
    api({
      'PATCH /users/1': async () => {
        throw new ApiError(422, LAST_ADMIN)
      },
    })
    const wrapper = await mountTeam()

    await roleSelect(wrapper, 'ann@acme.test').setValue('agent')
    await flushPromises()

    expect(section(wrapper, 'people-heading').find('[role="alert"]').text()).toBe(LAST_ADMIN)
    expect((roleSelect(wrapper, 'ann@acme.test').element as HTMLSelectElement).value).toBe('admin')
  })

  it('deactivates someone: they move to Deactivated, with a notice', async () => {
    const gone = { ...bob, deactivated_at: '2026-12-04T10:00:00.000Z' }
    api({ 'POST /users/2/deactivate': async () => ({ user: gone }) })
    const wrapper = await mountTeam()

    await button(wrapper, 'people-heading', 'bob@acme.test', 'Deactivate').trigger('click')
    await flushPromises()

    expect(request).toHaveBeenCalledWith('POST', '/users/2/deactivate')
    expect(people(wrapper).map((li) => li.text().split(' · ')[0])).toEqual(['ann@acme.test'])
    expect(
      section(wrapper, 'deactivated-heading')
        .findAll('li')
        .map((li) => li.text().split(' · ')[0]),
    ).toEqual(['bob@acme.test (agent)', 'dee@acme.test (agent)'])
    expect(wrapper.find('[role="status"]').text()).toBe(
      "bob@acme.test deactivated. They've been signed out everywhere.",
    )
  })

  it('reactivates someone: they move back to People', async () => {
    api({ 'POST /users/4/reactivate': async () => ({ user: { ...dee, deactivated_at: null } }) })
    const wrapper = await mountTeam()

    await button(wrapper, 'deactivated-heading', 'dee@acme.test', 'Reactivate').trigger('click')
    await flushPromises()

    expect(request).toHaveBeenCalledWith('POST', '/users/4/reactivate')
    expect(people(wrapper).map((li) => li.text().split(' · ')[0])).toEqual([
      'ann@acme.test',
      'bob@acme.test',
      'dee@acme.test',
    ])
    expect(section(wrapper, 'deactivated-heading').text()).toContain('Nobody is deactivated.')
    expect(wrapper.find('[role="status"]').text()).toBe(
      'dee@acme.test reactivated. They can sign in again.',
    )
  })

  it('holds every role select and button while a change is on its way', async () => {
    const pending = deferred<{ user: User }>()
    api({ 'POST /users/2/deactivate': () => pending.promise })
    const wrapper = await mountTeam()

    await button(wrapper, 'people-heading', 'bob@acme.test', 'Deactivate').trigger('click')

    const controls = [
      ...section(wrapper, 'people-heading').findAll('select, button'),
      ...section(wrapper, 'deactivated-heading').findAll('button'),
    ]
    expect(controls.length).toBe(5)
    expect(controls.every((c) => c.attributes('disabled') !== undefined)).toBe(true)
    pending.resolve({ user: { ...bob, deactivated_at: '2026-12-04T10:00:00.000Z' } })
    await flushPromises()
  })

  it('reloads both lists when the person has already moved on (404)', async () => {
    let lists = 0
    api({
      'GET /users': async () => {
        lists += 1
        return { users: lists === 1 ? [ann, bob] : [ann] }
      },
      'POST /users/2/deactivate': async () => {
        throw new ApiError(404, "That person doesn't exist.")
      },
    })
    const wrapper = await mountTeam()

    await button(wrapper, 'people-heading', 'bob@acme.test', 'Deactivate').trigger('click')
    await flushPromises()

    expect(section(wrapper, 'people-heading').find('[role="alert"]').text()).toBe(
      "That person doesn't exist.",
    )
    expect(people(wrapper).map((li) => li.text().split(' · ')[0])).toEqual(['ann@acme.test'])
  })

  it('goes back to sign-in when the session has ended', async () => {
    api({
      'PATCH /users/2': async () => {
        throw new ApiError(401, 'Not signed in.')
      },
    })
    const wrapper = await mountTeam()

    await roleSelect(wrapper, 'bob@acme.test').setValue('admin')

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
  })

  describe('changing yourself', () => {
    it('demoting yourself re-reads the session, so the admin parts go away', async () => {
      api({
        'PATCH /users/1': async () => ({ user: { ...ann, role: 'agent' } }),
        'GET /session': async () => ({ user: { ...ann, role: 'agent' }, company }),
      })
      const wrapper = await mountTeam()

      await roleSelect(wrapper, 'ann@acme.test').setValue('agent')
      await flushPromises()

      expect(request).toHaveBeenCalledWith('GET', '/session')
      expect(useAuthStore().user?.role).toBe('agent')
      expect(wrapper.find('select').exists()).toBe(false)
      expect(section(wrapper, 'invite-heading').exists()).toBe(false)
    })

    it('asks before deactivating yourself, and does nothing if you cancel', async () => {
      api()
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
      const wrapper = await mountTeam()

      await button(wrapper, 'people-heading', 'ann@acme.test', 'Deactivate').trigger('click')
      await flushPromises()

      expect(confirm).toHaveBeenCalledWith('This signs you out everywhere. Deactivate yourself?')
      expect(request).not.toHaveBeenCalledWith('POST', '/users/1/deactivate')
    })

    it('goes to sign-in after deactivating yourself', async () => {
      api({
        'POST /users/1/deactivate': async () => ({
          user: { ...ann, deactivated_at: '2026-12-04T10:00:00.000Z' },
        }),
      })
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      const wrapper = await mountTeam()

      await button(wrapper, 'people-heading', 'ann@acme.test', 'Deactivate').trigger('click')

      await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
      expect(useAuthStore().signedIn).toBe(false)
    })

    it("doesn't ask before deactivating someone else", async () => {
      api({
        'POST /users/2/deactivate': async () => ({
          user: { ...bob, deactivated_at: '2026-12-04T10:00:00.000Z' },
        }),
      })
      const confirm = vi.spyOn(window, 'confirm')
      const wrapper = await mountTeam()

      await button(wrapper, 'people-heading', 'bob@acme.test', 'Deactivate').trigger('click')
      await flushPromises()

      expect(confirm).not.toHaveBeenCalled()
    })
  })
})

describe('people store: roles and deactivation', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    request.mockReset()
  })

  it('lists the deactivated, changes a role, deactivates and reactivates', async () => {
    const store = usePeopleStore()

    request.mockResolvedValueOnce({ users: [dee] })
    await expect(store.fetchDeactivated()).resolves.toEqual([dee])
    expect(request).toHaveBeenLastCalledWith('GET', '/users?deactivated=1')

    request.mockResolvedValueOnce({ user: bob })
    await expect(store.changeRole(2, 'admin')).resolves.toEqual(bob)
    expect(request).toHaveBeenLastCalledWith('PATCH', '/users/2', { role: 'admin' })

    request.mockResolvedValueOnce({ user: bob })
    await store.deactivate(2)
    expect(request).toHaveBeenLastCalledWith('POST', '/users/2/deactivate')

    request.mockResolvedValueOnce({ user: dee })
    await store.reactivate(4)
    expect(request).toHaveBeenLastCalledWith('POST', '/users/4/reactivate')
  })
})
