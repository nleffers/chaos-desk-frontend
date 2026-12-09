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
  company: { id: 7, name: 'Acme', handle: 'acme' },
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
    const field = (wrapper: Awaited<ReturnType<typeof mountAt>>, name: string) =>
      wrapper.find(`input[name="${name}"]`)

    it('signs the company up, with its handle, and goes home', async () => {
      request.mockResolvedValue(signedIn)
      const wrapper = await mountAt('/sign-up', SignUpView)

      await field(wrapper, 'company_name').setValue('Acme')
      await field(wrapper, 'email_address').setValue('ann@acme.test')
      await field(wrapper, 'password').setValue('secret')
      await wrapper.find('form').trigger('submit')
      await flushPromises()

      expect(request).toHaveBeenCalledWith('POST', '/registration', {
        company_name: 'Acme',
        company_handle: 'acme',
        email_address: 'ann@acme.test',
        password: 'secret',
      })
      expect(router.currentRoute.value.name).toBe('home')
    })

    it('fills the handle in from the company name as it is typed', async () => {
      const wrapper = await mountAt('/sign-up', SignUpView)
      const handle = field(wrapper, 'company_handle').element as HTMLInputElement

      await field(wrapper, 'company_name').setValue('Acme')
      expect(handle.value).toBe('acme')
      await field(wrapper, 'company_name').setValue('Acme Support, Inc.')
      expect(handle.value).toBe('acme-support-inc')
    })

    it('stops following the name once the handle is edited, and follows again if cleared', async () => {
      const wrapper = await mountAt('/sign-up', SignUpView)
      const handle = field(wrapper, 'company_handle')

      await field(wrapper, 'company_name').setValue('Acme')
      await handle.setValue('acme-help')
      await field(wrapper, 'company_name').setValue('Acme Support')
      expect((handle.element as HTMLInputElement).value).toBe('acme-help')

      await handle.setValue('')
      await field(wrapper, 'company_name').setValue('Acme Supports')
      expect((handle.element as HTMLInputElement).value).toBe('acme-supports')
    })

    it('keeps only lowercase letters, digits and hyphens as the handle is typed', async () => {
      const wrapper = await mountAt('/sign-up', SignUpView)
      const handle = field(wrapper, 'company_handle')

      await handle.setValue('Acme_Help!')
      expect((handle.element as HTMLInputElement).value).toBe('acmehelp')
      // A character that changes nothing is still removed from the screen.
      await handle.setValue('acmehelp!')
      expect((handle.element as HTMLInputElement).value).toBe('acmehelp')
    })

    it("shows the API's message when the handle is taken", async () => {
      request.mockRejectedValue(new ApiError(422, 'That handle is already in use.'))
      const wrapper = await mountAt('/sign-up', SignUpView)

      await wrapper.find('form').trigger('submit')
      await flushPromises()

      expect(wrapper.find('[role="alert"]').text()).toBe('That handle is already in use.')
      expect(router.currentRoute.value.name).toBe('sign-up')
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
        path === '/tickets?limit=50' ? { tickets: [] } : undefined,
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
