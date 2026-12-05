// The signed-in user and company (record 0002: Pinia for shared state that changes). The API's
// session cookie is the real state; this store mirrors what GET /session last said.
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { ApiError, apiRequest, type Company, type SignedIn, type User } from '@/api'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const company = ref<Company | null>(null)
  // Whether GET /session has been asked yet. The router guard asks once, on the first navigation.
  const checked = ref(false)

  const signedIn = computed(() => user.value !== null)

  function set(session: SignedIn | null): void {
    user.value = session?.user ?? null
    company.value = session?.company ?? null
  }

  // A 401 means signed out. Anything else (the API down, say) is thrown for the caller.
  async function fetchSession(): Promise<void> {
    try {
      set(await apiRequest<SignedIn>('GET', '/session'))
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        set(null)
      } else {
        throw error
      }
    } finally {
      checked.value = true
    }
  }

  async function signIn(emailAddress: string, password: string): Promise<void> {
    set(await apiRequest<SignedIn>('POST', '/session', { email_address: emailAddress, password }))
  }

  async function signUp(
    companyName: string,
    companyHandle: string,
    emailAddress: string,
    password: string,
  ): Promise<void> {
    set(
      await apiRequest<SignedIn>('POST', '/registration', {
        company_name: companyName,
        company_handle: companyHandle,
        email_address: emailAddress,
        password,
      }),
    )
  }

  // A 401 here means the session had already ended (expired, or signed out elsewhere), which is
  // the outcome asked for, so the local state is cleared either way.
  async function signOut(): Promise<void> {
    try {
      await apiRequest<void>('DELETE', '/session')
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        throw error
      }
    }
    set(null)
  }

  // "Sign out everywhere" (API repo api#60): ends every session this user has, this one included.
  // As with signOut, a 401 means this session had already ended, so the local state is cleared
  // either way.
  async function signOutEverywhere(): Promise<void> {
    try {
      await apiRequest<void>('DELETE', '/session', { everywhere: true })
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        throw error
      }
    }
    set(null)
  }

  // POST /password. The API answers the same way for any address, so the screen shows its message
  // as it is.
  async function requestPasswordReset(emailAddress: string): Promise<string> {
    const data = await apiRequest<{ message: string }>('POST', '/password', {
      email_address: emailAddress,
    })
    return data.message
  }

  // PATCH /password with the emailed token. The API ends every session the user has, so this tab
  // is treated as signed out too.
  async function resetPassword(token: string, password: string): Promise<void> {
    await apiRequest<void>('PATCH', '/password', { token, password })
    set(null)
  }

  // POST /invitation_acceptance with the emailed token (API repo api#57): the invited person sets
  // their password. Unlike a reset, the API ends no sessions, so this tab's state is left alone.
  async function acceptInvitation(token: string, password: string): Promise<void> {
    await apiRequest<void>('POST', '/invitation_acceptance', { token, password })
  }

  // Forgets the user without asking the API, for when a call has just answered 401: the session
  // already ended on the server (expired, or signed out elsewhere).
  function clear(): void {
    set(null)
  }

  return {
    user,
    company,
    checked,
    signedIn,
    fetchSession,
    signIn,
    signUp,
    signOut,
    signOutEverywhere,
    requestPasswordReset,
    resetPassword,
    acceptInvitation,
    clear,
  }
})
