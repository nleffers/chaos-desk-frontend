<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink } from 'vue-router'

import { errorMessage } from '@/api'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const emailAddress = ref('')
const sent = ref<string | null>(null)
const error = ref<string | null>(null)
const submitting = ref(false)

// The API answers the same way whether or not the address has an account, so this does too.
async function submit(): Promise<void> {
  submitting.value = true
  error.value = null
  try {
    sent.value = await auth.requestPasswordReset(emailAddress.value)
  } catch (caught) {
    error.value = errorMessage(caught)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <main>
    <h1>Reset your password</h1>
    <p v-if="sent" role="status">{{ sent }}</p>
    <form v-else @submit.prevent="submit">
      <label>
        Email address
        <input v-model="emailAddress" type="email" autocomplete="email" required />
      </label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="submitting">Send reset link</button>
    </form>
    <p><RouterLink :to="{ name: 'sign-in' }">Back to sign in</RouterLink></p>
  </main>
</template>
