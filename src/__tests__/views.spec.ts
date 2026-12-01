import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import type { Component } from 'vue'

import { ApiError, apiRequest } from '@/api'
import { routes } from '@/router'
import { useAuthStore } from '@/stores/auth'
import HomeView from '@/views/HomeView.vue'
import SignInView from '@/views/SignInView.vue'
import SignUpView from '@/views/SignUpView.vue'

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  apiRequest: vi.fn<typeof import('@/api').apiRequest>(),
}))

const request = vi.mocked(apiRequest)
const signedIn = {
  user: { id: 1, email_address: 'ann@acme.test', role: 'admin' as const },
  company: { id: 7, name: 'Acme' },
}

let pinia: Pinia
let router: Router

// The views on their own, with the real routes but no guard: the guard has its own tests.
async function mountAt(path: string, view: Component) {
  await router.push(path)
  return mount(view, { global: { plugins: [pinia, router] } })
}

describe('the views', () => {
  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    router = createRouter({ history: createMemoryHistory(), routes })
    request.mockReset()
  })

  describe('sign in', () => {
    it('signs in and goes home', async () => {
      request.mockResolvedValue(signedIn)
      const wrapper = await mountAt('/sign-in', SignInView)

      await wrapper.find('input[type="email"]').setValue('ann@acme.test')
      await wrapper.find('input[type="password"]').setValue('secret')
      await wrapper.find('form').trigger('submit')
      await flushPromises()

      expect(request).toHaveBeenCalledWith('POST', '/session', {
        email_address: 'ann@acme.test',
        password: 'secret',
      })
      expect(router.currentRoute.value.name).toBe('home')
    })

    it("shows the API's message and stays put when sign-in fails", async () => {
      request.mockRejectedValue(new ApiError(401, 'Try another email address or password.'))
      const wrapper = await mountAt('/sign-in', SignInView)

      await wrapper.find('form').trigger('submit')
      await flushPromises()

      expect(wrapper.find('[role="alert"]').text()).toBe('Try another email address or password.')
      expect(router.currentRoute.value.name).toBe('sign-in')
    })
  })

  describe('sign up', () => {
    it('signs the company up and goes home', async () => {
      request.mockResolvedValue(signedIn)
      const wrapper = await mountAt('/sign-up', SignUpView)

      await wrapper.find('input[type="text"]').setValue('Acme')
      await wrapper.find('input[type="email"]').setValue('ann@acme.test')
      await wrapper.find('input[type="password"]').setValue('secret')
      await wrapper.find('form').trigger('submit')
      await flushPromises()

      expect(request).toHaveBeenCalledWith('POST', '/registration', {
        company_name: 'Acme',
        email_address: 'ann@acme.test',
        password: 'secret',
      })
      expect(router.currentRoute.value.name).toBe('home')
    })

    it("shows an invalid sign-up's errors", async () => {
      request.mockRejectedValue(
        new ApiError(422, 'Request failed (status 422)', ["Name can't be blank"]),
      )
      const wrapper = await mountAt('/sign-up', SignUpView)

      await wrapper.find('form').trigger('submit')
      await flushPromises()

      expect(wrapper.find('[role="alert"]').text()).toBe("Name can't be blank")
    })
  })

  describe('home', () => {
    it('shows the company and user, and signs out to the sign-in page', async () => {
      useAuthStore().$patch({ user: signedIn.user, company: signedIn.company })
      request.mockImplementation(async (_method, path) =>
        path === '/tickets' ? { tickets: [] } : undefined,
      )
      const wrapper = await mountAt('/', HomeView)

      expect(wrapper.find('h1').text()).toBe('Acme')
      expect(wrapper.text()).toContain('Signed in as ann@acme.test')

      await wrapper.find('button').trigger('click')
      await flushPromises()

      expect(request).toHaveBeenCalledWith('DELETE', '/session')
      expect(router.currentRoute.value.name).toBe('sign-in')
    })
  })
})
