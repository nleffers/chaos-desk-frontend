<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { errorMessage } from '@/api'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()

const companyName = ref('')
const emailAddress = ref('')
const password = ref('')
const error = ref<string | null>(null)
const submitting = ref(false)

// Signs up the company and its first admin; the API signs the admin in at the same time.
async function submit(): Promise<void> {
  submitting.value = true
  error.value = null
  try {
    await auth.signUp(companyName.value, emailAddress.value, password.value)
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
    <h1>Sign up your company</h1>
    <form @submit.prevent="submit">
      <label>
        Company name
        <input v-model="companyName" type="text" autocomplete="organization" required />
      </label>
      <label>
        Your email address
        <input v-model="emailAddress" type="email" autocomplete="email" required />
      </label>
      <label>
        Password
        <input v-model="password" type="password" autocomplete="new-password" required />
      </label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="submitting">Sign up</button>
    </form>
    <p>Already signed up? <RouterLink :to="{ name: 'sign-in' }">Sign in</RouterLink></p>
  </main>
</template>
