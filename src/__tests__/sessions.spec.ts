import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'

import { ApiError, apiRequest, type User, type UserSession } from '@/api'
import { browserLabel } from '@/format'
import { addAuthGuard, routes } from '@/router'
import { useAuthStore } from '@/stores/auth'
import { usePeopleStore } from '@/stores/people'
import { useTicketsStore } from '@/stores/tickets'
import HomeView from '@/views/HomeView.vue'
import TeamView from '@/views/TeamView.vue'
import UserSessionsView from '@/views/UserSessionsView.vue'

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  apiRequest: vi.fn<typeof import('@/api').apiRequest>(),
}))

// Sign out everywhere, and an admin's view of a user's sessions (frontend#36, API repo api#60).
const request = vi.mocked(apiRequest)
const company = { id: 7, name: 'Acme', handle: 'acme' }
const ann: User = { id: 1, email_address: 'ann@acme.test', role: 'admin', deactivated_at: null }
const bob: User = { id: 2, email_address: 'bob@acme.test', role: 'agent', deactivated_at: null }

// MDN's example user agents (User-Agent header page, Dec 4, 2026).
const UA = {
  chromeMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  chromeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  chromeAndroid:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  edgeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
  edgeAndroid:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36 EdgA/141.0.0.0',
  operaWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36 OPR/124.0.0.0 (Edition developer)',
  firefoxMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:138.0) Gecko/20100101 Firefox/138.0',
  firefoxAndroid: 'Mozilla/5.0 (Android 15; Mobile; rv:136.0) Gecko/136.0 Firefox/136.0',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  safariIPhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
}

describe('browserLabel', () => {
  it.each([
    [UA.chromeMac, 'Chrome on macOS'],
    [UA.chromeWindows, 'Chrome on Windows'],
    [UA.chromeAndroid, 'Chrome on Android'],
    [UA.edgeWindows, 'Edge on Windows'],
    [UA.edgeAndroid, 'Edge on Android'],
    [UA.operaWindows, 'Opera on Windows'],
    [UA.firefoxMac, 'Firefox on macOS'],
    [UA.firefoxAndroid, 'Firefox on Android'],
    [UA.safariMac, 'Safari on macOS'],
    [UA.safariIPhone, 'Safari on iPhone'],
  ])('labels %s', (userAgent, label) => {
    expect(browserLabel(userAgent)).toBe(label)
  })

  it("says it doesn't know rather than guessing", () => {
    expect(browserLabel(null)).toBe('Unknown browser')
    expect(browserLabel('')).toBe('Unknown browser')
    expect(browserLabel('curl/8.5.0')).toBe('Unknown browser')
    expect(browserLabel(`${UA.chromeMac} Chromium/143.0.0.0`)).toBe('Unknown browser')
  })
})

const thisOne: UserSession = {
  id: 10,
  ip_address: '203.0.113.7',
  user_agent: UA.chromeMac,
  created_at: '2026-12-04T10:40:00.000Z',
  last_seen_at: '2026-12-04T11:02:00.000Z',
  current: true,
}
const phone: UserSession = {
  id: 11,
  ip_address: '198.51.100.8',
  user_agent: UA.safariIPhone,
  created_at: '2026-12-03T08:00:00.000Z',
  last_seen_at: '2026-12-04T07:30:00.000Z',
  current: false,
}

type Handler = (body: unknown) => Promise<unknown>

describe('the sessions page', () => {
  let pinia: Pinia
  let router: Router

  function api(handlers: Record<string, Handler> = {}) {
    request.mockImplementation((method, path, body) => {
      const handler = handlers[`${method} ${path}`]
      if (handler) return handler(body)
      if (method === 'GET' && path === '/users') return Promise.resolve({ users: [ann, bob] })
      if (method === 'GET' && path === '/users/2/sessions') {
        return Promise.resolve({ sessions: [{ ...phone, current: false }] })
      }
      if (method === 'GET' && path === '/users/1/sessions') {
        return Promise.resolve({ sessions: [thisOne, phone] })
      }
      return Promise.reject(new Error(`unexpected ${method} ${path}`))
    })
  }

  async function mountSessions(userId: number, user: User = ann) {
    useAuthStore().$patch({ user, company })
    await router.push(`/team/${userId}/sessions`)
    const wrapper = mount(UserSessionsView, { global: { plugins: [pinia, router] } })
    await flushPromises()
    return wrapper
  }

  type Wrapper = Awaited<ReturnType<typeof mountSessions>>
  const lines = (w: Wrapper) => w.findAll('li')
  function endButton(w: Wrapper, index: number) {
    const found = lines(w)
      [index]?.findAll('button')
      .find((b) => b.text() === 'End')
    if (!found) throw new Error('no End button')
    return found
  }
  const endAllButton = (w: Wrapper) => w.findAll('button').find((b) => b.text() === 'End all')!

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    router = createRouter({ history: createMemoryHistory(), routes })
    request.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("lists someone's sessions: browser, address, when signed in and last seen", async () => {
    api()
    const wrapper = await mountSessions(2)

    expect(wrapper.find('h1').text()).toBe('Sessions for bob@acme.test')
    expect(lines(wrapper)[0]?.text()).toMatch(
      /^Safari on iPhone · 198\.51\.100\.8 · signed in \S.* · last seen \S.* · End$/,
    )
    expect(lines(wrapper)[0]?.find('span').attributes('title')).toBe(UA.safariIPhone)
    expect(wrapper.text()).not.toContain('This includes the browser')
  })

  it('marks the session this browser is using, on your own page', async () => {
    api()
    const wrapper = await mountSessions(1)

    expect(lines(wrapper)[0]?.text()).toMatch(/^Chrome on macOS \(this session\) · 203\.0\.113\.7/)
    expect(lines(wrapper)[1]?.text()).not.toContain('(this session)')
    expect(wrapper.text()).toContain("This includes the browser you're using now.")
  })

  it('ends one of someone else’s sessions without asking, then reloads', async () => {
    let lists = 0
    api({
      'GET /users/2/sessions': async () => {
        lists += 1
        return { sessions: lists === 1 ? [phone] : [] }
      },
      'DELETE /users/2/sessions/11': async () => undefined,
    })
    const confirm = vi.spyOn(window, 'confirm')
    const wrapper = await mountSessions(2)

    await endButton(wrapper, 0).trigger('click')
    await flushPromises()

    expect(confirm).not.toHaveBeenCalled()
    expect(request).toHaveBeenCalledWith('DELETE', '/users/2/sessions/11')
    expect(wrapper.find('[role="status"]').text()).toBe(
      'Session ended. That browser is signed out on its next request.',
    )
    expect(wrapper.text()).toContain('No signed-in sessions.')
  })

  it('ends all of someone else’s sessions', async () => {
    api({ 'DELETE /users/2/sessions': async () => undefined })
    const wrapper = await mountSessions(2)

    await endAllButton(wrapper).trigger('click')
    await flushPromises()

    expect(request).toHaveBeenCalledWith('DELETE', '/users/2/sessions')
    expect(wrapper.find('[role="status"]').text()).toBe(
      'All sessions ended. Each browser is signed out on its next request.',
    )
  })

  it('asks before ending the session this browser uses, and does nothing if cancelled', async () => {
    api()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const wrapper = await mountSessions(1)

    await endButton(wrapper, 0).trigger('click')
    await endAllButton(wrapper).trigger('click')
    await flushPromises()

    expect(confirm).toHaveBeenCalledTimes(2)
    expect(confirm).toHaveBeenCalledWith('This signs you out here. Continue?')
    expect(request).not.toHaveBeenCalledWith('DELETE', expect.anything())
  })

  it('goes to sign-in after ending the session this browser uses', async () => {
    api({ 'DELETE /users/1/sessions/10': async () => undefined })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const wrapper = await mountSessions(1)

    await endButton(wrapper, 0).trigger('click')

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
    expect(useAuthStore().signedIn).toBe(false)
  })

  it('goes to sign-in after ending all of your own sessions', async () => {
    api({ 'DELETE /users/1/sessions': async () => undefined })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const wrapper = await mountSessions(1)

    await endAllButton(wrapper).trigger('click')

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
  })

  it('doesn’t ask before ending another of your own sessions', async () => {
    api({ 'DELETE /users/1/sessions/11': async () => undefined })
    const confirm = vi.spyOn(window, 'confirm')
    const wrapper = await mountSessions(1)

    await endButton(wrapper, 1).trigger('click')
    await flushPromises()

    expect(confirm).not.toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('user-sessions')
  })

  it('holds every button while one is on its way', async () => {
    let finish!: () => void
    api({
      'DELETE /users/2/sessions/11': () =>
        new Promise<undefined>((done) => (finish = () => done(undefined))),
    })
    const wrapper = await mountSessions(2)

    await endButton(wrapper, 0).trigger('click')

    const buttons = wrapper.findAll('button')
    expect(buttons.every((b) => b.attributes('disabled') !== undefined)).toBe(true)
    finish()
    await flushPromises()
  })

  it('reloads when the session has already gone (404)', async () => {
    let lists = 0
    api({
      'GET /users/2/sessions': async () => {
        lists += 1
        return { sessions: lists === 1 ? [phone] : [] }
      },
      'DELETE /users/2/sessions/11': async () => {
        throw new ApiError(404, "That session doesn't exist.")
      },
    })
    const wrapper = await mountSessions(2)

    await endButton(wrapper, 0).trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toBe("That session doesn't exist.")
    expect(wrapper.text()).toContain('No signed-in sessions.')
  })

  it("shows the API's refusal to an agent who opens the page", async () => {
    api({
      'GET /users/2/sessions': async () => {
        throw new ApiError(403, 'Only an admin can do that.')
      },
    })
    const wrapper = await mountSessions(2, bob)

    expect(wrapper.find('[role="alert"]').text()).toBe('Only an admin can do that.')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('goes back to sign-in when the session has ended', async () => {
    api({
      'GET /users/2/sessions': async () => {
        throw new ApiError(401, 'Not signed in.')
      },
    })
    await mountSessions(2)

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('sign-in'))
  })
})

describe('sign out everywhere', () => {
  let pinia: Pinia
  let router: Router

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    router = createRouter({ history: createMemoryHistory(), routes })
    request.mockReset()
  })

  async function mountHome() {
    useAuthStore().$patch({ user: ann, company })
    await router.push('/')
    const wrapper = mount(HomeView, { global: { plugins: [pinia, router] } })
    await flushPromises()
    return wrapper
  }

  const everywhere = (w: Awaited<ReturnType<typeof mountHome>>) =>
    w.findAll('button').find((b) => b.text() === 'Sign out everywhere')!

  it('ends every session, forgets the tickets, and goes to sign-in', async () => {
    request.mockImplementation(async (method, path) => {
      if (method === 'GET' && path === '/tickets?limit=50') return { tickets: [] }
      if (method === 'DELETE' && path === '/session') return undefined
      throw new Error(`unexpected ${method} ${path}`)
    })
    const wrapper = await mountHome()
    const clear = vi.spyOn(useTicketsStore(), 'clear')

    await everywhere(wrapper).trigger('click')
    await flushPromises()

    expect(request).toHaveBeenCalledWith('DELETE', '/session', { everywhere: true })
    expect(useAuthStore().signedIn).toBe(false)
    expect(clear).toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('sign-in')
  })

  it("shows the error and stays signed in when it can't reach the server", async () => {
    request.mockImplementation(async (method, path) => {
      if (method === 'GET' && path === '/tickets?limit=50') return { tickets: [] }
      throw new ApiError(0, "Can't reach the server. Try again in a moment.")
    })
    const wrapper = await mountHome()

    await everywhere(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.find('header [role="alert"]').text()).toBe(
      "Can't reach the server. Try again in a moment.",
    )
    expect(useAuthStore().signedIn).toBe(true)
  })
})

describe('the way in', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    request.mockReset()
  })

  it('gives admins a Sessions link per person on the team page, and agents none', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createRouter({ history: createMemoryHistory(), routes })
    request.mockImplementation(async (method, path) => {
      if (path === '/users') return { users: [ann, bob] }
      if (path === '/users?deactivated=1') return { users: [] }
      if (path === '/invitations') return { invitations: [] }
      throw new Error(`unexpected ${method} ${path}`)
    })
    useAuthStore().$patch({ user: ann, company })
    await router.push('/team')
    const admin = mount(TeamView, { global: { plugins: [pinia, router] } })
    await flushPromises()

    const links = admin.findAll('a').filter((a) => a.text() === 'Sessions')
    expect(links.map((a) => a.attributes('href'))).toEqual(['/team/1/sessions', '/team/2/sessions'])

    useAuthStore().$patch({ user: bob })
    const agent = mount(TeamView, { global: { plugins: [pinia, router] } })
    await flushPromises()
    expect(agent.findAll('a').filter((a) => a.text() === 'Sessions')).toHaveLength(0)
  })

  it('opens the sessions page for a signed-in user, and sends a signed-out one to sign-in', async () => {
    request.mockResolvedValue({ user: ann, company })
    const router = createRouter({ history: createMemoryHistory(), routes })
    addAuthGuard(router)
    await router.push('/team/2/sessions')
    expect(router.currentRoute.value.name).toBe('user-sessions')

    setActivePinia(createPinia())
    request.mockRejectedValue(new ApiError(401, 'Not signed in.'))
    const signedOut = createRouter({ history: createMemoryHistory(), routes })
    addAuthGuard(signedOut)
    await signedOut.push('/team/2/sessions')
    expect(signedOut.currentRoute.value.name).toBe('sign-in')
  })

  it('lists, ends one and ends all through the people store', async () => {
    const people = usePeopleStore()

    request.mockResolvedValueOnce({ sessions: [phone] })
    await expect(people.fetchSessions(2)).resolves.toEqual([phone])
    expect(request).toHaveBeenLastCalledWith('GET', '/users/2/sessions')

    request.mockResolvedValueOnce(undefined)
    await people.endSession(2, 11)
    expect(request).toHaveBeenLastCalledWith('DELETE', '/users/2/sessions/11')

    request.mockResolvedValueOnce(undefined)
    await people.endAllSessions(2)
    expect(request).toHaveBeenLastCalledWith('DELETE', '/users/2/sessions')
  })
})
