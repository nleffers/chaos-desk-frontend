import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'

import { ApiError, apiRequest } from '@/api'
import { addAuthGuard, routes } from '@/router'

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  apiRequest: vi.fn<typeof import('@/api').apiRequest>(),
}))

const request = vi.mocked(apiRequest)
const signedIn = {
  user: { id: 1, email_address: 'ann@acme.test', role: 'admin' as const },
  company: { id: 7, name: 'Acme', handle: 'acme' },
}

function makeRouter() {
  const router = createRouter({ history: createMemoryHistory(), routes })
  addAuthGuard(router)
  return router
}

describe('the auth guard', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    request.mockReset()
  })

  it('sends a signed-out visitor to sign-in', async () => {
    request.mockRejectedValue(new ApiError(401, 'Not signed in.'))
    const router = makeRouter()

    await router.push('/')

    expect(router.currentRoute.value.name).toBe('sign-in')
  })

  it('sends a signed-in user away from sign-in and sign-up', async () => {
    request.mockResolvedValue(signedIn)
    const router = makeRouter()

    await router.push('/sign-up')

    expect(router.currentRoute.value.name).toBe('home')
  })

  it('asks the API only once', async () => {
    request.mockResolvedValue(signedIn)
    const router = makeRouter()

    await router.push('/')
    await router.push('/sign-in')

    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('GET', '/session')
  })

  it('carries on as signed out when the API cannot be reached', async () => {
    request.mockRejectedValue(new ApiError(0, "Can't reach the server."))
    const router = makeRouter()

    await router.push('/')

    expect(router.currentRoute.value.name).toBe('sign-in')
  })

  it('opens a ticket by its id for a signed-in user', async () => {
    request.mockResolvedValue(signedIn)
    const router = makeRouter()

    await router.push('/tickets/7')

    expect(router.currentRoute.value.name).toBe('ticket')
    expect(router.currentRoute.value.params.id).toBe('7')
  })

  it('sends a signed-out visitor from a ticket to sign-in', async () => {
    request.mockRejectedValue(new ApiError(401, 'Not signed in.'))
    const router = makeRouter()

    await router.push('/tickets/7')

    expect(router.currentRoute.value.name).toBe('sign-in')
  })

  it('opens the new-ticket form for a signed-in user, and sends a signed-out one to sign-in', async () => {
    request.mockResolvedValue(signedIn)
    const router = makeRouter()
    await router.push('/tickets/new')
    expect(router.currentRoute.value.name).toBe('new-ticket')

    request.mockRejectedValue(new ApiError(401, 'Not signed in.'))
    const signedOut = makeRouter()
    setActivePinia(createPinia())
    await signedOut.push('/tickets/new')
    expect(signedOut.currentRoute.value.name).toBe('sign-in')
  })

  it('opens the team page for a signed-in user, and sends a signed-out one to sign-in', async () => {
    request.mockResolvedValue(signedIn)
    const router = makeRouter()
    await router.push('/team')
    expect(router.currentRoute.value.name).toBe('team')

    setActivePinia(createPinia())
    request.mockRejectedValue(new ApiError(401, 'Not signed in.'))
    const signedOutRouter = makeRouter()
    await signedOutRouter.push('/team')
    expect(signedOutRouter.currentRoute.value.name).toBe('sign-in')
  })

  it('opens the invitation link for anyone, signed in or not', async () => {
    request.mockResolvedValue(signedIn)
    const router = makeRouter()
    await router.push('/accept-invitation#tok123')
    expect(router.currentRoute.value.name).toBe('accept-invitation')

    setActivePinia(createPinia())
    request.mockRejectedValue(new ApiError(401, 'Not signed in.'))
    const signedOutRouter = makeRouter()
    await signedOutRouter.push('/accept-invitation#tok123')
    expect(signedOutRouter.currentRoute.value.name).toBe('accept-invitation')
  })

  it('sends a ticket address without a numeric id home', async () => {
    request.mockResolvedValue(signedIn)
    const router = makeRouter()

    for (const path of ['/tickets/abc', '/tickets/7x', '/tickets/']) {
      await router.push(path)
      expect(router.currentRoute.value.name).toBe('home')
    }
  })

  it('sends an unknown path home', async () => {
    request.mockResolvedValue(signedIn)
    const router = makeRouter()

    await router.push('/no-such-page')

    expect(router.currentRoute.value.name).toBe('home')
  })
})
