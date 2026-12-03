import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import type { Component } from 'vue'

import { ApiError, apiRequest } from '@/api'
import { addAuthGuard, routes } from '@/router'
import { useAuthStore } from '@/stores/auth'
import ForgotPasswordView from '@/views/ForgotPasswordView.vue'
import ResetPasswordView from '@/views/ResetPasswordView.vue'
import SignInView from '@/views/SignInView.vue'

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  apiRequest: vi.fn<typeof import('@/api').apiRequest>(),
}))

const request = vi.mocked(apiRequest)
const signedIn = {
  user: { id: 1, email_address: 'ann@acme.test', role: 'admin' as const },
  company: { id: 7, name: 'Acme', handle: 'acme' },
}
const SENT = 'If that address has an account, a reset link is on its way.'

let pinia: Pinia
let router: Router

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  router = createRouter({ history: createMemoryHistory(), routes })
  request.mockReset()
})

async function mountAt(path: string, view: Component) {
  await router.push(path)
  return mount(view, { global: { plugins: [pinia, router] } })
}

describe('auth store: password reset', () => {
  it('asks for a reset email and returns the API message', async () => {
    request.mockResolvedValue({ message: SENT })

    await expect(useAuthStore().requestPasswordReset('ann@acme.test')).resolves.toBe(SENT)
    expect(request).toHaveBeenCalledWith('POST', '/password', { email_address: 'ann@acme.test' })
  })

  it('sets the new password and treats this tab as signed out', async () => {
    request.mockResolvedValue(undefined)
    const auth = useAuthStore()
    auth.$patch({ user: signedIn.user, company: signedIn.company })

    await auth.resetPassword('tok123', 'a new password')

    expect(request).toHaveBeenCalledWith('PATCH', '/password', {
      token: 'tok123',
      password: 'a new password',
    })
    expect(auth.signedIn).toBe(false)
  })
})

describe('the guard on the reset routes', () => {
  beforeEach(() => {
    addAuthGuard(router)
  })

  it('sends a signed-in user away from forgot-password', async () => {
    request.mockResolvedValue(signedIn)

    await router.push('/forgot-password')

    expect(router.currentRoute.value.name).toBe('home')
  })

  it('lets anyone open the emailed link, signed in or not', async () => {
    request.mockResolvedValue(signedIn)

    await router.push('/reset-password#tok123')

    expect(router.currentRoute.value.name).toBe('reset-password')
  })
})

describe('forgot password', () => {
  it("shows the API's message instead of the form once sent", async () => {
    request.mockResolvedValue({ message: SENT })
    const wrapper = await mountAt('/forgot-password', ForgotPasswordView)

    await wrapper.find('input[type="email"]').setValue('ann@acme.test')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[role="status"]').text()).toBe(SENT)
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('shows a rate-limit message and keeps the form', async () => {
    request.mockRejectedValue(new ApiError(429, 'Too many attempts. Try again later.'))
    const wrapper = await mountAt('/forgot-password', ForgotPasswordView)

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toBe('Too many attempts. Try again later.')
    expect(wrapper.find('form').exists()).toBe(true)
  })
})

describe('reset password', () => {
  it('reads the token from the link and takes it out of the address bar', async () => {
    await mountAt('/reset-password#tok123', ResetPasswordView)
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('reset-password')
    expect(router.currentRoute.value.hash).toBe('')
  })

  it('sets the password with that token, then goes to sign-in with a notice', async () => {
    request.mockResolvedValue(undefined)
    const wrapper = await mountAt('/reset-password#tok123', ResetPasswordView)

    await wrapper.find('input[type="password"]').setValue('a new password')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(request).toHaveBeenCalledWith('PATCH', '/password', {
      token: 'tok123',
      password: 'a new password',
    })
    expect(router.currentRoute.value.name).toBe('sign-in')
    expect(router.currentRoute.value.query).toEqual({ reset: '1' })
  })

  it('says the link is incomplete when it has no token', async () => {
    const wrapper = await mountAt('/reset-password', ResetPasswordView)

    expect(wrapper.find('[role="alert"]').text()).toBe('This reset link is incomplete.')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('a').attributes('href')).toBe('/forgot-password')
  })

  it('swaps the form for a request-a-new-link message when the API refuses the link', async () => {
    request.mockRejectedValue(
      new ApiError(422, 'That reset link is invalid or has expired. Ask for a new one.'),
    )
    const wrapper = await mountAt('/reset-password#tok123', ResetPasswordView)

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toBe(
      'That reset link is invalid or has expired. Ask for a new one.',
    )
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('keeps the form and shows what was wrong with the password', async () => {
    request.mockRejectedValue(
      new ApiError(422, 'Request failed (status 422)', ["Password can't be blank"]),
    )
    const wrapper = await mountAt('/reset-password#tok123', ResetPasswordView)

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('form [role="alert"]').text()).toBe("Password can't be blank")
  })
})

describe('sign in after a reset', () => {
  it('shows the notice, and links to forgot-password', async () => {
    const wrapper = await mountAt('/sign-in?reset=1', SignInView)

    expect(wrapper.find('[role="status"]').text()).toBe(
      'Your password has been reset. Sign in with the new one.',
    )
    expect(wrapper.find('a[href="/forgot-password"]').exists()).toBe(true)
  })
})
