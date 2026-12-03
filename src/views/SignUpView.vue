<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { errorMessage } from '@/api'
import { cleanHandle, handleFrom, HANDLE_MAX_LENGTH } from '@/handle'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()

const companyName = ref('')
const companyHandle = ref('')
// Whether the handle has been typed in. Until it has, it follows the company name.
const handleEdited = ref(false)
const emailAddress = ref('')
const password = ref('')
const error = ref<string | null>(null)
const submitting = ref(false)

watch(companyName, (name) => {
  if (!handleEdited.value) {
    companyHandle.value = handleFrom(name)
  }
})

// Cleans what's typed as it's typed. The cleaned value is written back to the input too: when a
// dropped character leaves the value unchanged, Vue wouldn't redraw the input, and the character
// would stay on screen. Clearing the field hands it back to the company name.
function onHandleInput(event: Event): void {
  const input = event.target as HTMLInputElement
  const cleaned = cleanHandle(input.value)
  input.value = cleaned
  companyHandle.value = cleaned
  handleEdited.value = cleaned !== ''
}

// Signs up the company and its first admin; the API signs the admin in at the same time.
async function submit(): Promise<void> {
  submitting.value = true
  error.value = null
  try {
    await auth.signUp(companyName.value, companyHandle.value, emailAddress.value, password.value)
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
        <input
          v-model="companyName"
          name="company_name"
          type="text"
          autocomplete="organization"
          required
        />
      </label>
      <label>
        Company handle
        <input
          :value="companyHandle"
          name="company_handle"
          type="text"
          autocomplete="off"
          required
          minlength="2"
          :maxlength="HANDLE_MAX_LENGTH"
          aria-describedby="company-handle-hint"
          @input="onHandleInput"
        />
      </label>
      <p id="company-handle-hint">Used in your support email address. It can't be changed later.</p>
      <label>
        Your email address
        <input
          v-model="emailAddress"
          name="email_address"
          type="email"
          autocomplete="email"
          required
        />
      </label>
      <label>
        Password
        <input
          v-model="password"
          name="password"
          type="password"
          autocomplete="new-password"
          required
        />
      </label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="submitting">Sign up</button>
    </form>
    <p>Already signed up? <RouterLink :to="{ name: 'sign-in' }">Sign in</RouterLink></p>
  </main>
</template>
