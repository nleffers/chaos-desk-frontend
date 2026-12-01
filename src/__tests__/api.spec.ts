import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, apiRequest, errorMessage } from '@/api'

vi.mock('@/config', () => ({ getConfig: () => ({ apiUrl: 'http://api.test' }) }))

function respondWith(status: number, body?: unknown): void {
  const text = body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(text, { status })))
}

async function failureOf(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.catch((caught: unknown) => caught)
  expect(error).toBeInstanceOf(ApiError)
  return error as ApiError
}

describe('apiRequest', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('prefixes apiUrl and sends credentials, with no body or Content-Type on a GET', async () => {
    respondWith(200, { user: { id: 1 } })

    const data = await apiRequest('GET', '/session')

    expect(fetch).toHaveBeenCalledWith('http://api.test/session', {
      method: 'GET',
      credentials: 'include',
    })
    expect(data).toEqual({ user: { id: 1 } })
  })

  it('sends a body as JSON', async () => {
    respondWith(201, {})

    await apiRequest('POST', '/session', { email_address: 'ann@acme.test', password: 'secret' })

    expect(fetch).toHaveBeenCalledWith('http://api.test/session', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email_address":"ann@acme.test","password":"secret"}',
    })
  })

  it('returns undefined for 204 No Content', async () => {
    respondWith(204)

    await expect(apiRequest('DELETE', '/session')).resolves.toBeUndefined()
  })

  it("throws the API's message and status on an error", async () => {
    respondWith(401, { error: 'Try another email address or password.' })

    const error = await failureOf(apiRequest('POST', '/session', {}))

    expect(error.status).toBe(401)
    expect(error.message).toBe('Try another email address or password.')
  })

  it("keeps an invalid sign-up's list of errors", async () => {
    respondWith(422, { errors: ["Name can't be blank", 'Email address is invalid'] })

    const error = await failureOf(apiRequest('POST', '/registration', {}))

    expect(error.details).toEqual(["Name can't be blank", 'Email address is invalid'])
    expect(errorMessage(error)).toBe("Name can't be blank Email address is invalid")
  })

  it('falls back to the status when the error body is not JSON', async () => {
    respondWith(500, '<html>oops</html>')

    const error = await failureOf(apiRequest('GET', '/session'))

    expect(error.message).toBe('Request failed (status 500)')
  })

  it('reports status 0 when the API cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    const error = await failureOf(apiRequest('GET', '/session'))

    expect(error.status).toBe(0)
    expect(errorMessage(error)).toBe("Can't reach the server. Try again in a moment.")
  })
})

describe('errorMessage', () => {
  it('gives a general message for anything that is not an ApiError', () => {
    expect(errorMessage(new Error('boom'))).toBe('Something went wrong. Try again.')
  })
})
