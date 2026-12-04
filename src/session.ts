// What a screen does when a call answers 401: the session ended on the server (expired, or signed
// out elsewhere). Forget the user and the ticket list, so nothing from this company stays in the
// tab, and start again at sign-in.
import type { Router } from 'vue-router'

import { useAuthStore } from '@/stores/auth'
import { useTicketsStore } from '@/stores/tickets'

export async function returnToSignIn(router: Router): Promise<void> {
  useAuthStore().clear()
  useTicketsStore().clear()
  await router.push({ name: 'sign-in' })
}
