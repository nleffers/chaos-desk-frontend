// Runtime configuration, loaded from /config.json before the app mounts (record 0001).
// The same build runs in every environment; only this file differs between them.

export interface AppConfig {
  readonly apiUrl: string
}

export class ConfigError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ConfigError'
  }
}

const CONFIG_PATH = '/config.json'
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1'])

let loaded: AppConfig | undefined

// Fetches and validates /config.json. Each failure throws a ConfigError with its own message.
export async function fetchConfig(): Promise<AppConfig> {
  let response: Response
  try {
    // no-store: never reuse a cached copy, whatever headers the host sends.
    response = await fetch(CONFIG_PATH, { cache: 'no-store' })
  } catch (error) {
    throw new ConfigError('config.json could not be loaded', { cause: error })
  }

  if (!response.ok) {
    throw new ConfigError(`config.json could not be loaded (status ${response.status})`)
  }

  // Parsing the body, not checking Content-Type, is what catches the host's
  // single-page-app fallback (index.html with 200 OK).
  let body: unknown
  try {
    body = await response.json()
  } catch (error) {
    throw new ConfigError('config.json is missing or not JSON', { cause: error })
  }

  const apiUrl = readApiUrl(body)
  return Object.freeze({ apiUrl })
}

function readApiUrl(body: unknown): string {
  const value =
    typeof body === 'object' && body !== null ? (body as Record<string, unknown>).apiUrl : undefined

  const url = typeof value === 'string' ? parseAbsoluteUrl(value) : null
  if (typeof value !== 'string' || url === null) {
    throw new ConfigError('config.json: apiUrl is missing or invalid')
  }

  const isLocalHttp = url.protocol === 'http:' && LOCAL_HOSTNAMES.has(url.hostname)
  if (url.protocol !== 'https:' && !isLocalHttp) {
    throw new ConfigError('config.json: apiUrl must use https')
  }

  return value
}

// new URL() without a base throws for anything that isn't an absolute URL.
// (URL.parse does the same without the try/catch, but older browsers lack it.)
function parseAbsoluteUrl(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

// Loads the config once, before mount. main.ts calls this.
export async function loadConfig(): Promise<AppConfig> {
  loaded = await fetchConfig()
  return loaded
}

// Reads the loaded config. Throws if called before loadConfig() has finished.
export function getConfig(): AppConfig {
  if (loaded === undefined) {
    throw new Error('getConfig() called before loadConfig() finished')
  }
  return loaded
}
