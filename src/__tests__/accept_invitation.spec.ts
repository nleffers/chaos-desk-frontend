import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { flushPromises, mount } from '@vue/test-utils'
import type { Component } from 'vue'

import { ApiError, apiRequest } from '@/api'
import { routes } from '@/router'
import { useAuthStore } from '@/stores/auth'
import AcceptInvitationView from '@/views/AcceptInvitationView.vue'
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
const BAD_LINK = 'That invitation link is invalid or has expired. Ask for a new one.'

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

async function choosePassword(wrapper: Awaited<ReturnType<typeof mountAt>>, password: string) {
  await wrapper.find('input[type="password"]').setValue(password)
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

describe('auth store: accepting an invitation', () => {
  it("sends the token and password, and leaves this tab's session alone", async () => {
    request.mockResolvedValue(undefined)
    const auth = useAuthStore()
    auth.$patch({ user: signedIn.user, company: signedIn.company })

    await auth.acceptInvitation('tok123', "cat's own password")

    expect(request).toHaveBeenCalledWith('POST', '/invitation_acceptance', {
      token: 'tok123',
      password: "cat's own password",
    })
    expect(auth.signedIn).toBe(true)
  })
})

describe('accepting an invitation', () => {
  it('reads the token from the link and takes it out of the address bar', async () => {
    await mountAt('/accept-invitation#tok123', AcceptInvitationView)
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('accept-invitation')
    expect(router.currentRoute.value.hash).toBe('')
  })

  it('sets the password with that token, then goes to sign-in with a notice', async () => {
    request.mockResolvedValue(undefined)
    const wrapper = await mountAt('/accept-invitation#tok123', AcceptInvitationView)

    await choosePassword(wrapper, "cat's own password")

    expect(request).toHaveBeenCalledWith('POST', '/invitation_acceptance', {
      token: 'tok123',
      password: "cat's own password",
    })
    expect(router.currentRoute.value.name).toBe('sign-in')
    expect(router.currentRoute.value.query).toEqual({ invited: '1' })
  })

  it('says the link is incomplete when it has no token', async () => {
    const wrapper = await mountAt('/accept-invitation', AcceptInvitationView)

    expect(wrapper.find('[role="alert"]').text()).toBe('This invitation link is incomplete.')
    expect(wrapper.text()).toContain('An admin on your team can send you a new invitation.')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('swaps the form for a message when the API refuses the link', async () => {
    request.mockRejectedValue(new ApiError(422, BAD_LINK))
    const wrapper = await mountAt('/accept-invitation#tok123', AcceptInvitationView)

    await choosePassword(wrapper, "cat's own password")

    expect(wrapper.find('[role="alert"]').text()).toBe(BAD_LINK)
    expect(wrapper.text()).toContain('An admin on your team can send you a new invitation.')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('keeps the form and shows what was wrong with the password', async () => {
    request.mockRejectedValue(
      new ApiError(422, 'Request failed (status 422)', ['Password is too long']),
    )
    const wrapper = await mountAt('/accept-invitation#tok123', AcceptInvitationView)

    await choosePassword(wrapper, 'x'.repeat(73))

    expect(wrapper.find('form [role="alert"]').text()).toBe('Password is too long')
  })

  it("can't be sent twice while the first is on its way", async () => {
    let finish!: () => void
    request.mockReturnValue(new Promise<undefined>((done) => (finish = () => done(undefined))))
    const wrapper = await mountAt('/accept-invitation#tok123', AcceptInvitationView)

    await wrapper.find('input[type="password"]').setValue("cat's own password")
    await wrapper.find('form').trigger('submit')

    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined()
    finish()
    await flushPromises()
  })

  describe('in a tab signed in as someone else', () => {
    it('stays put and says so, instead of bouncing home', async () => {
      request.mockResolvedValue(undefined)
      useAuthStore().$patch({ user: signedIn.user, company: signedIn.company })
      const wrapper = await mountAt('/accept-invitation#tok123', AcceptInvitationView)

      await choosePassword(wrapper, "cat's own password")

      expect(router.currentRoute.value.name).toBe('accept-invitation')
      expect(wrapper.find('[role="status"]').text()).toBe(
        'Your password is set. This browser is signed in as ann@acme.test. Sign out, then sign in with your email address and new password.',
      )
      expect(wrapper.find('form').exists()).toBe(false)
    })

    it('signs out, then goes to sign-in with the notice', async () => {
      request.mockResolvedValue(undefined)
      useAuthStore().$patch({ user: signedIn.user, company: signedIn.company })
      const wrapper = await mountAt('/accept-invitation#tok123', AcceptInvitationView)
      await choosePassword(wrapper, "cat's own password")

      await wrapper.find('button[type="button"]').trigger('click')
      await flushPromises()

      expect(request).toHaveBeenLastCalledWith('DELETE', '/session')
      expect(useAuthStore().signedIn).toBe(false)
      expect(router.currentRoute.value.name).toBe('sign-in')
      expect(router.currentRoute.value.query).toEqual({ invited: '1' })
    })
  })
})

describe('sign in after accepting', () => {
  it('shows the notice', async () => {
    const wrapper = await mountAt('/sign-in?invited=1', SignInView)

    expect(wrapper.find('[role="status"]').text()).toBe(
      'Your account is ready. Sign in with your email address and new password.',
    )
  })
})
