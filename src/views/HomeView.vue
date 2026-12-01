<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'

import { errorMessage } from '@/api'
import { useAuthStore } from '@/stores/auth'

// The signed-in landing page. The ticket list replaces the placeholder in frontend#5.
const auth = useAuthStore()
const router = useRouter()

const error = ref<string | null>(null)

async function signOut(): Promise<void> {
  error.value = null
  try {
    await auth.signOut()
    await router.push({ name: 'sign-in' })
  } catch (caught) {
    error.value = errorMessage(caught)
  }
}
</script>

<template>
  <main>
    <header>
      <h1>{{ auth.company?.name }}</h1>
      <p>
        Signed in as {{ auth.user?.email_address }}
        <button type="button" @click="signOut">Sign out</button>
      </p>
      <p v-if="error" role="alert">{{ error }}</p>
    </header>
    <p>Tickets will show here.</p>
  </main>
</template>
