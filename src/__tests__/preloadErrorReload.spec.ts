import { afterEach, describe, expect, it, vi } from 'vitest'

import { installPreloadErrorReload, RELOAD_FLAG, type ReloadHost } from '../preloadErrorReload'

function makeHost(storage: () => Storage) {
  const target = new EventTarget()
  const reload = vi.fn<() => void>()
  const host: ReloadHost = {
    addEventListener: (type, listener) => target.addEventListener(type, listener),
    get sessionStorage() {
      return storage()
    },
    location: { reload },
  }
  installPreloadErrorReload(host)

  function firePreloadError(): Event {
    const event = new Event('vite:preloadError', { cancelable: true })
    target.dispatchEvent(event)
    return event
  }

  return { reload, firePreloadError }
}

afterEach(() => {
  window.sessionStorage.clear()
})

describe('installPreloadErrorReload', () => {
  it('reloads on the first preload error and sets the session flag', () => {
    const { reload, firePreloadError } = makeHost(() => window.sessionStorage)

    const event = firePreloadError()

    expect(reload).toHaveBeenCalledOnce()
    expect(event.defaultPrevented).toBe(true)
    expect(window.sessionStorage.getItem(RELOAD_FLAG)).toBe('1')
  })

  it('lets the error surface once this session has already reloaded', () => {
    window.sessionStorage.setItem(RELOAD_FLAG, '1')
    const { reload, firePreloadError } = makeHost(() => window.sessionStorage)

    const event = firePreloadError()

    expect(reload).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('reloads only once when errors keep coming in the same page', () => {
    const { reload, firePreloadError } = makeHost(() => window.sessionStorage)

    firePreloadError()
    const second = firePreloadError()

    expect(reload).toHaveBeenCalledOnce()
    expect(second.defaultPrevented).toBe(false)
  })

  it('does not reload when sessionStorage cannot be accessed', () => {
    const { reload, firePreloadError } = makeHost(() => {
      throw new DOMException('Access denied', 'SecurityError')
    })

    const event = firePreloadError()

    expect(reload).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('does not reload when the flag cannot be stored', () => {
    const fullStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      },
    } as unknown as Storage
    const { reload, firePreloadError } = makeHost(() => fullStorage)

    const event = firePreloadError()

    expect(reload).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })
})
