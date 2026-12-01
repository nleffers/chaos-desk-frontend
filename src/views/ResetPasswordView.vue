<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { ApiError, errorMessage } from '@/api'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

// The emailed link carries the token after "#" (API repo record 0005), which the browser never
// sends to the server hosting this page. Read it once, then take it out of the address bar and
// the browser history.
const token = route.hash.slice(1)
if (token !== '') {
  void router.replace({ name: 'reset-password' })
}

const password = ref('')
const error = ref<string | null>(null)
// Set when the API refuses the link itself (invalid or expired), not the password.
const linkProblem = ref<string | null>(token === '' ? 'This reset link is incomplete.' : null)
const submitting = ref(false)

async function submit(): Promise<void> {
  submitting.value = true
  error.value = null
  try {
    await auth.resetPassword(token, password.value)
    await router.push({ name: 'sign-in', query: { reset: '1' } })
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
</script>

<template>
  <main>
    <h1>Choose a new password</h1>
    <template v-if="linkProblem">
      <p role="alert">{{ linkProblem }}</p>
      <p><RouterLink :to="{ name: 'forgot-password' }">Ask for a new link</RouterLink></p>
    </template>
    <form v-else @submit.prevent="submit">
      <label>
        New password
        <input v-model="password" type="password" autocomplete="new-password" required />
      </label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="submitting">Set new password</button>
    </form>
  </main>
</template>
