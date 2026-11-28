// Stale tabs reload themselves (record 0003). A tab left open across a deploy can ask for
// a hashed file the new deploy removed; the import fails and Vite fires vite:preloadError.
// Reload once per session to pick up the new build. If the flag is already set, or
// sessionStorage can't be used, let the error surface instead of risking a reload loop.

export const RELOAD_FLAG = 'chaosdesk:preload-error-reloaded'

export interface ReloadHost {
  addEventListener(type: 'vite:preloadError', listener: (event: Event) => void): void
  readonly sessionStorage: Storage
  readonly location: { reload(): void }
}

export function installPreloadErrorReload(host: ReloadHost = window): void {
  host.addEventListener('vite:preloadError', (event) => {
    if (!claimReload(host)) {
      return
    }
    // Stops Vite rethrowing the import error while the page reloads.
    event.preventDefault()
    host.location.reload()
  })
}

// True only the first time in a session, and only if the flag could be stored.
function claimReload(host: ReloadHost): boolean {
  try {
    const storage = host.sessionStorage
    if (storage.getItem(RELOAD_FLAG) !== null) {
      return false
    }
    storage.setItem(RELOAD_FLAG, '1')
    return true
  } catch {
    return false
  }
}
