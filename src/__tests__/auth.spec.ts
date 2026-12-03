import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { ApiError, apiRequest } from '@/api'
import { useAuthStore } from '@/stores/auth'

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  apiRequest: vi.fn<typeof import('@/api').apiRequest>(),
}))

const request = vi.mocked(apiRequest)
const signedIn = {
  user: { id: 1, email_address: 'ann@acme.test', role: 'admin' as const },
  company: { id: 7, name: 'Acme', handle: 'acme' },
}

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    request.mockReset()
  })

  it('takes the user and company from GET /session', async () => {
    request.mockResolvedValue(signedIn)
    const auth = useAuthStore()

    await auth.fetchSession()

    expect(request).toHaveBeenCalledWith('GET', '/session')
    expect(auth.signedIn).toBe(true)
    expect(auth.company?.name).toBe('Acme')
    expect(auth.checked).toBe(true)
  })

  it('treats a 401 from GET /session as signed out', async () => {
    request.mockRejectedValue(new ApiError(401, 'Not signed in.'))
    const auth = useAuthStore()

    await auth.fetchSession()

    expect(auth.signedIn).toBe(false)
    expect(auth.checked).toBe(true)
  })

  it('passes on other failures, but still records that it asked', async () => {
    request.mockRejectedValue(new ApiError(0, "Can't reach the server."))
    const auth = useAuthStore()

    await expect(auth.fetchSession()).rejects.toThrow("Can't reach the server.")
    expect(auth.checked).toBe(true)
  })

  it('signs in with POST /session', async () => {
    request.mockResolvedValue(signedIn)
    const auth = useAuthStore()

    await auth.signIn('ann@acme.test', 'secret')

    expect(request).toHaveBeenCalledWith('POST', '/session', {
      email_address: 'ann@acme.test',
      password: 'secret',
    })
    expect(auth.user?.email_address).toBe('ann@acme.test')
  })

  it('signs up with POST /registration', async () => {
    request.mockResolvedValue(signedIn)
    const auth = useAuthStore()

    await auth.signUp('Acme', 'acme', 'ann@acme.test', 'secret')

    expect(request).toHaveBeenCalledWith('POST', '/registration', {
      company_name: 'Acme',
      company_handle: 'acme',
      email_address: 'ann@acme.test',
      password: 'secret',
    })
    expect(auth.signedIn).toBe(true)
  })

  it('signs out, even when the session had already ended', async () => {
    request
      .mockResolvedValueOnce(signedIn)
      .mockRejectedValueOnce(new ApiError(401, 'Not signed in.'))
    const auth = useAuthStore()
    await auth.signIn('ann@acme.test', 'secret')

    await auth.signOut()

    expect(request).toHaveBeenLastCalledWith('DELETE', '/session')
    expect(auth.signedIn).toBe(false)
  })

  it('stays signed in if sign-out fails for another reason', async () => {
    request
      .mockResolvedValueOnce(signedIn)
      .mockRejectedValueOnce(new ApiError(0, "Can't reach the server."))
    const auth = useAuthStore()
    await auth.signIn('ann@acme.test', 'secret')

    await expect(auth.signOut()).rejects.toThrow("Can't reach the server.")
    expect(auth.signedIn).toBe(true)
  })
})
