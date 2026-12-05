import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'

import { ApiError, apiRequest, type Invitation, type User } from '@/api'
import { routes } from '@/router'
import { useAuthStore } from '@/stores/auth'
import { usePeopleStore } from '@/stores/people'
import TeamView from '@/views/TeamView.vue'

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  apiRequest: vi.fn<typeof import('@/api').apiRequest>(),
}))

const request = vi.mocked(apiRequest)
const company = { id: 7, name: 'Acme', handle: 'acme' }
const ann: User = { id: 1, email_address: 'ann@acme.test', role: 'admin' }
const bob: User = { id: 2, email_address: 'bob@acme.test', role: 'agent' }
const cat: Invitation = {
  id: 3,
  email_address: 'cat@acme.test',
  role: 'agent',
  invitation_sent_at: '2026-12-04T17:40:00.000Z',
}
const dan: Invitation = {
  id: 4,
  email_address: 'dan@acme.test',
  role: 'admin',
  invitation_sent_at: '2026-12-03T09:00:00.000Z',
}

// A reply the test hands over when it chooses.
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

type Handler = (body: unknown) => Promise<unknown>

describe('the team page', () => {
  let pinia: Pinia
  let router: Router

  // Answers by method and path; anything not given gets the usual lists.
  function api(handlers: Record<string, Handler> = {}) {
    request.mockImplementation((method, path, body) => {
      const handler = handlers[`${method} ${path}`]
      if (handler) return handler(body)
      if (method === 'GET' && path === '/users') return Promise.resolve({ users: [ann, bob] })
      if (method === 'GET' && path === '/invitations') {
        return Promise.resolve({ invitations: [cat, dan] })
      }
      // frontend#35: the admin's page also lists deactivated people (team_people.spec.ts).
      if (method === 'GET' && path === '/users?deactivated=1') return Promise.resolve({ users: [] })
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

  function rows(wrapper: Awaited<ReturnType<typeof mountTeam>>, heading: string) {
    return wrapper.find(`section[aria-labelledby="${heading}"]`).findAll('li')
  }

  function buttonIn(row: ReturnType<typeof rows>[number] | undefined, label: string) {
    const button = row?.findAll('button').find((b) => b.text() === label)
    if (!button) throw new Error(`no ${label} button`)
    return button
  }

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    router = createRouter({ history: createMemoryHistory(), routes })
    request.mockReset()
  })

  describe('for an agent', () => {
    it('shows the people and nothing an admin manages, without asking for invitations', async () => {
      api()
      const wrapper = await mountTeam(bob)

      expect(rows(wrapper, 'people-heading').map((li) => li.text())).toEqual([
        'ann@acme.test (admin)',
        'bob@acme.test (agent)',
      ])
      expect(wrapper.find('section[aria-labelledby="invitations-heading"]').exists()).toBe(false)
      expect(wrapper.find('form').exists()).toBe(false)
      expect(request).toHaveBeenCalledTimes(1)
      expect(request).toHaveBeenCalledWith('GET', '/users')
    })
  })

  describe('for an admin', () => {
    it('shows each pending invitation with when it was sent, and the invite form', async () => {
      api()
      const wrapper = await mountTeam()

      const invitations = rows(wrapper, 'invitations-heading')
      expect(invitations).toHaveLength(2)
      // Whole lines: Vue drops a line break between two elements, so the " · "s keep them apart.
      expect(invitations[0]?.text()).toMatch(
        /^cat@acme\.test \(agent\) · sent \S.* · Resend · Cancel$/,
      )
      expect(invitations[0]?.find('time').attributes('datetime')).toBe(cat.invitation_sent_at)
      expect(invitations[1]?.text()).toMatch(/^dan@acme\.test \(admin\) · sent /)
      expect(wrapper.find('form').exists()).toBe(true)
      expect((wrapper.find('select[name="role"]').element as HTMLSelectElement).value).toBe('agent')
    })

    it('says when there are no pending invitations', async () => {
      api({ 'GET /invitations': async () => ({ invitations: [] }) })
      const wrapper = await mountTeam()

      expect(wrapper.find('section[aria-labelledby="invitations-heading"]').text()).toContain(
        'No pending invitations.',
      )
    })

    it('invites someone: the request, the new row, a notice, and an empty form', async () => {
      const eve: Invitation = { ...cat, id: 5, email_address: 'eve@acme.test', role: 'admin' }
      api({ 'POST /invitations': async () => ({ invitation: eve }) })
      const wrapper = await mountTeam()

      await wrapper.find('input[name="email_address"]').setValue('eve@acme.test')
      await wrapper.find('select[name="role"]').setValue('admin')
      await wrapper.find('form').trigger('submit')
      await flushPromises()

      expect(request).toHaveBeenCalledWith('POST', '/invitations', {
        email_address: 'eve@acme.test',
        role: 'admin',
      })
      expect(rows(wrapper, 'invitations-heading').map((li) => li.text().split(' · ')[0])).toEqual([
        'cat@acme.test (agent)',
        'dan@acme.test (admin)',
        'eve@acme.test (admin)',
      ])
      expect(wrapper.find('[role="status"]').text()).toBe('Invitation sent to eve@acme.test.')
      expect((wrapper.find('input[name="email_address"]').element as HTMLInputElement).value).toBe(
        '',
      )
      expect((wrapper.find('select[name="role"]').element as HTMLSelectElement).value).toBe('agent')
    })

    it("shows the API's refusal and keeps what was typed", async () => {
      api({
        'POST /invitations': async () => {
          throw new ApiError(422, 'That email address is already in use.')
        },
      })
      const wrapper = await mountTeam()

      await wrapper.find('input[name="email_address"]').setValue('gil@globex.test')
      await wrapper.find('form').trigger('submit')
      await flushPromises()

      expect(wrapper.find('form [role="alert"]').text()).toBe(
        'That email address is already in use.',
      )
      expect((wrapper.find('input[name="email_address"]').element as HTMLInputElement).value).toBe(
        'gil@globex.test',
      )
      expect(rows(wrapper, 'invitations-heading')).toHaveLength(2)
    })

    it("can't send an invitation twice while the first is on its way", async () => {
      const pending = deferred<{ invitation: Invitation }>()
      api({ 'POST /invitations': () => pending.promise })
      const wrapper = await mountTeam()

      await wrapper.find('input[name="email_address"]').setValue('eve@acme.test')
      await wrapper.find('form').trigger('submit')

      expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined()
      pending.resolve({ invitation: { ...cat, id: 5, email_address: 'eve@acme.test' } })
      await flushPromises()
      expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
    })

    it('resends: the new time, and a notice that the old link no longer works', async () => {
      const resent = { ...cat, invitation_sent_at: '2026-12-05T08:00:00.000Z' }
      api({ 'POST /invitations/3/resend': async () => ({ invitation: resent }) })
      const wrapper = await mountTeam()

      await buttonIn(rows(wrapper, 'invitations-heading')[0], 'Resend').trigger('click')
      await flushPromises()

      expect(request).toHaveBeenCalledWith('POST', '/invitations/3/resend')
      expect(rows(wrapper, 'invitations-heading')[0]?.find('time').attributes('datetime')).toBe(
        resent.invitation_sent_at,
      )
      expect(wrapper.find('[role="status"]').text()).toBe(
        'A new link was sent to cat@acme.test. The old one no longer works.',
      )
    })

    it('cancels: the row goes, with a notice', async () => {
      api({ 'DELETE /invitations/3': async () => undefined })
      const wrapper = await mountTeam()

      await buttonIn(rows(wrapper, 'invitations-heading')[0], 'Cancel').trigger('click')
      await flushPromises()

      expect(request).toHaveBeenCalledWith('DELETE', '/invitations/3')
      expect(rows(wrapper, 'invitations-heading').map((li) => li.text().split(' · ')[0])).toEqual([
        'dan@acme.test (admin)',
      ])
      expect(wrapper.find('[role="status"]').text()).toBe('Invitation to cat@acme.test cancelled.')
    })

    it('holds every Resend and Cancel while one is on its way', async () => {
      const pending = deferred<undefined>()
      api({ 'DELETE /invitations/3': () => pending.promise })
      const wrapper = await mountTeam()

      await buttonIn(rows(wrapper, 'invitations-heading')[0], 'Cancel').trigger('click')

      const buttons = wrapper
        .find('section[aria-labelledby="invitations-heading"]')
        .findAll('button')
      expect(buttons).toHaveLength(4)
      expect(buttons.every((b) => b.attributes('disabled') !== undefined)).toBe(true)
      pending.resolve(undefined)
      await flushPromises()
    })

    it('reloads the list when an invitation has already gone', async () => {
      let lists = 0
      api({
        'GET /invitations': async () => {
          lists += 1
          return { invitations: lists === 1 ? [cat, dan] : [dan] }
        },
        'POST /invitations/3/resend': async () => {
          throw new ApiError(404, "That invitation doesn't exist.")
        },
      })
      const wrapper = await mountTeam()

      await buttonIn(rows(wrapper, 'invitations-heading')[0], 'Resend').trigger('click')
      await flushPromises()

      expect(
        wrapper.find('section[aria-labelledby="invitations-heading"] [role="alert"]').text(),
      ).toBe("That invitation doesn't exist.")
      expect(rows(wrapper, 'invitations-heading').map((li) => li.text().split(' · ')[0])).toEqual([
        'dan@acme.test (admin)',
      ])
    })

    it("shows an error when the invitations can't load, and still shows the people", async () => {
      api({
        'GET /invitations': async () => {
          throw new ApiError(0, "Can't reach the server. Try again in a moment.")
        },
      })
      const wrapper = await mountTeam()

      expect(wrapper.find('section[aria-labelledby="invitations-heading"]').text()).toContain(
        "Couldn't load the invitations: Can't reach the server.",
      )
      expect(rows(wrapper, 'people-heading')).toHaveLength(2)
      expect(wrapper.find('form').exists()).toBe(true)
    })

    it("shows an error when the people can't load, and still shows the invitations", async () => {
      api({
        'GET /users': async () => {
          throw new ApiError(500, 'Request failed (status 500)')
        },
      })
      const wrapper = await mountTeam()

      expect(wrapper.find('section[aria-labelledby="people-heading"] [role="alert"]').text()).toBe(
        "Couldn't load the team: Request failed (status 500)",
      )
      expect(rows(wrapper, 'invitations-heading')).toHaveLength(2)
    })

    it('goes back to sign-in when the session has ended', async () => {
      api({
        'POST /invitations/3/resend': async () => {
          throw new ApiError(401, 'Not signed in.')
        },
      })
      const wrapper = await mountTeam()

      await buttonIn(rows(wrapper, 'invitations-heading')[0], 'Resend').trigger('click')

      await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
      expect(useAuthStore().signedIn).toBe(false)
    })
  })
})

describe('people store: invitations', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    request.mockReset()
  })

  it('lists, invites, resends and cancels', async () => {
    const people = usePeopleStore()

    request.mockResolvedValueOnce({ invitations: [cat] })
    await expect(people.fetchInvitations()).resolves.toEqual([cat])
    expect(request).toHaveBeenLastCalledWith('GET', '/invitations')

    request.mockResolvedValueOnce({ invitation: cat })
    await expect(people.invite('cat@acme.test', 'agent')).resolves.toEqual(cat)
    expect(request).toHaveBeenLastCalledWith('POST', '/invitations', {
      email_address: 'cat@acme.test',
      role: 'agent',
    })

    request.mockResolvedValueOnce({ invitation: cat })
    await expect(people.resendInvitation(3)).resolves.toEqual(cat)
    expect(request).toHaveBeenLastCalledWith('POST', '/invitations/3/resend')

    request.mockResolvedValueOnce(undefined)
    await people.cancelInvitation(3)
    expect(request).toHaveBeenLastCalledWith('DELETE', '/invitations/3')
  })
})
