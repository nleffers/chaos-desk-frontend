import { afterEach, describe, expect, it, vi } from 'vitest'

import { ConfigError, fetchConfig } from '../config'

function stubFetch(result: Response | Error) {
  const fetchMock = vi.fn<typeof fetch>(() =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 })
}

// Resolves to whatever fetchConfig() rejects with, so a test can assert on it.
function configFailure(): Promise<unknown> {
  return fetchConfig().then(
    () => {
      throw new Error('expected fetchConfig() to fail')
    },
    (error: unknown) => error,
  )
}

function configError(message: string) {
  return expect.objectContaining({ name: 'ConfigError', message })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchConfig', () => {
  it('fetches /config.json without using the cache', async () => {
    const fetchMock = stubFetch(jsonResponse({ apiUrl: 'https://chaosdesk-api.nleffers.dev' }))

    await fetchConfig()

    expect(fetchMock).toHaveBeenCalledWith('/config.json', { cache: 'no-store' })
  })

  it('returns a frozen config with only the known fields', async () => {
    stubFetch(jsonResponse({ apiUrl: 'https://chaosdesk-api.nleffers.dev', extra: 'ignored' }))

    const config = await fetchConfig()

    expect(config).toEqual({ apiUrl: 'https://chaosdesk-api.nleffers.dev' })
    expect(Object.isFrozen(config)).toBe(true)
  })

  it.each(['http://localhost:3000', 'http://127.0.0.1:3000'])(
    'accepts http for the local host %s',
    async (apiUrl) => {
      stubFetch(jsonResponse({ apiUrl }))

      await expect(fetchConfig()).resolves.toEqual({ apiUrl })
    },
  )

  it('fails when the request itself fails, keeping the cause', async () => {
    const networkError = new TypeError('Failed to fetch')
    stubFetch(networkError)

    const error = await configFailure()

    expect(error).toBeInstanceOf(ConfigError)
    expect(error).toEqual(configError('config.json could not be loaded'))
    expect(error).toHaveProperty('cause', networkError)
  })

  it('fails when the response is not OK', async () => {
    stubFetch(new Response('Not Found', { status: 404 }))

    expect(await configFailure()).toEqual(
      configError('config.json could not be loaded (status 404)'),
    )
  })

  it("fails when the body is the host's index.html fallback", async () => {
    stubFetch(new Response('<!doctype html><html></html>', { status: 200 }))

    expect(await configFailure()).toEqual(configError('config.json is missing or not JSON'))
  })

  it.each([
    ['the body is null', null],
    ['the body is an array', []],
    ['apiUrl is missing', {}],
    ['apiUrl is not a string', { apiUrl: 42 }],
    ['apiUrl is empty', { apiUrl: '' }],
    ['apiUrl is a relative path', { apiUrl: '/api' }],
  ])('fails when %s', async (_case, body) => {
    stubFetch(jsonResponse(body))

    expect(await configFailure()).toEqual(configError('config.json: apiUrl is missing or invalid'))
  })

  it.each([
    ['http on a non-local host', 'http://chaosdesk-api.nleffers.dev'],
    ['a non-http scheme on a local host', 'ftp://localhost'],
    ['a javascript: URL', 'javascript:alert(1)'],
  ])('requires https for %s', async (_case, apiUrl) => {
    stubFetch(jsonResponse({ apiUrl }))

    expect(await configFailure()).toEqual(configError('config.json: apiUrl must use https'))
  })
})

describe('getConfig', () => {
  it('throws before loadConfig and returns the config after it', async () => {
    vi.resetModules()
    const { getConfig, loadConfig } = await import('../config')
    stubFetch(jsonResponse({ apiUrl: 'https://chaosdesk-api.nleffers.dev' }))

    expect(() => getConfig()).toThrow('getConfig() called before loadConfig() finished')

    await loadConfig()

    expect(getConfig()).toEqual({ apiUrl: 'https://chaosdesk-api.nleffers.dev' })
  })
})
