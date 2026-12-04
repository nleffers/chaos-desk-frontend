<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { ApiError, errorMessage } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useTicketsStore } from '@/stores/tickets'

// The emailed invitation link (frontend#34, API repo api#57): the invited person chooses a
// password, then signs in.
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

// The link carries the token after "#", which the browser never sends to the server hosting this
// page. Read it once, then take it out of the address bar and the browser history (as the reset
// page does).
const token = route.hash.slice(1)
if (token !== '') {
  void router.replace({ name: 'accept-invitation' })
}

const password = ref('')
const error = ref<string | null>(null)
// Set when the API refuses the link itself (invalid, expired, resent or used), not the password.
const linkProblem = ref<string | null>(token === '' ? 'This invitation link is incomplete.' : null)
const submitting = ref(false)
// Set when the password was saved in a tab signed in as someone else. Sign-in is for signed-out
// visitors only, so going there would land on that person's tickets instead.
const signedInAs = ref<string | null>(null)
const signOutError = ref<string | null>(null)

async function submit(): Promise<void> {
  submitting.value = true
  error.value = null
  try {
    await auth.acceptInvitation(token, password.value)
    if (auth.signedIn) {
      signedInAs.value = auth.user?.email_address ?? null
      return
    }
    await router.push({ name: 'sign-in', query: { invited: '1' } })
  } catch (caught) {
    // A 422 with a list is about the password; a 422 with only a message is about the link.
    if (caught instanceof ApiError && caught.status === 422 && caught.details.length === 0) {
      linkProblem.value = caught.message
    } else {
      error.value = errorMessage(caught)
    }
  } finally {
    submitting.value = false
  }
}

async function signOut(): Promise<void> {
  signOutError.value = null
  try {
    await auth.signOut()
    useTicketsStore().clear()
    await router.push({ name: 'sign-in', query: { invited: '1' } })
  } catch (caught) {
    signOutError.value = errorMessage(caught)
  }
}
</script>

<template>
  <main>
    <h1>Choose your password</h1>
    <template v-if="linkProblem">
      <p role="alert">{{ linkProblem }}</p>
      <p>An admin on your team can send you a new invitation.</p>
    </template>
    <template v-else-if="signedInAs">
      <p role="status">
        Your password is set. This browser is signed in as {{ signedInAs }}. Sign out, then sign in
        with your email address and new password.
      </p>
      <button type="button" @click="signOut">Sign out</button>
      <p v-if="signOutError" role="alert">{{ signOutError }}</p>
    </template>
    <form v-else @submit.prevent="submit">
      <label>
        Password
        <input v-model="password" type="password" autocomplete="new-password" required />
      </label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="submitting">Set password</button>
    </form>
  </main>
</template>
