<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { errorMessage } from '@/api'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

// The reset page comes here with ?reset=1 after setting a new password, and the
// accept-invitation page with ?invited=1 after an invited person chooses theirs.
const justReset = computed(() => route.query.reset === '1')
const justInvited = computed(() => route.query.invited === '1')

const emailAddress = ref('')
const password = ref('')
const error = ref<string | null>(null)
const submitting = ref(false)

async function submit(): Promise<void> {
  submitting.value = true
  error.value = null
  try {
    await auth.signIn(emailAddress.value, password.value)
    await router.push({ name: 'home' })
  } catch (caught) {
    error.value = errorMessage(caught)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <main>
    <h1>Sign in</h1>
    <p v-if="justReset" role="status">Your password has been reset. Sign in with the new one.</p>
    <p v-if="justInvited" role="status">
      Your account is ready. Sign in with your email address and new password.
    </p>
    <form @submit.prevent="submit">
      <label>
        Email address
        <input v-model="emailAddress" type="email" autocomplete="email" required />
      </label>
      <label>
        Password
        <input v-model="password" type="password" autocomplete="current-password" required />
      </label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="submitting">Sign in</button>
    </form>
    <p><RouterLink :to="{ name: 'forgot-password' }">Forgot your password?</RouterLink></p>
    <p>New company? <RouterLink :to="{ name: 'sign-up' }">Sign up</RouterLink></p>
  </main>
</template>
