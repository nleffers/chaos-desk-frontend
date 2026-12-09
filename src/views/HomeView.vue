<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { ApiError, errorMessage } from '@/api'
import { formatDateTime, personLabel, STATUS_LABELS } from '@/format'
import { returnToSignIn } from '@/session'
import { useAuthStore } from '@/stores/auth'
import { useTicketsStore } from '@/stores/tickets'

// The signed-in page: the company's ticket list.
const auth = useAuthStore()
const tickets = useTicketsStore()
const router = useRouter()

// 'loading' on every visit, so a list from before is never shown as current.
const status = ref<'loading' | 'ready' | 'failed'>('loading')
const loadError = ref<string | null>(null)
// "Load older tickets" (frontend#48): on its way, and why the last press failed. A failure keeps
// the list already shown, so the agent can press again.
const loadingOlder = ref(false)
const olderError = ref<string | null>(null)
const signOutError = ref<string | null>(null)

onMounted(loadTickets)

async function loadTickets(): Promise<void> {
  status.value = 'loading'
  loadError.value = null
  olderError.value = null
  try {
    await tickets.load()
    status.value = 'ready'
  } catch (caught) {
    // The session ended on the server (expired, or signed out elsewhere): start again at sign-in.
    if (caught instanceof ApiError && caught.status === 401) {
      await returnToSignIn(router)
      return
    }
    loadError.value = errorMessage(caught)
    status.value = 'failed'
  }
}

async function loadOlderTickets(): Promise<void> {
  loadingOlder.value = true
  olderError.value = null
  try {
    await tickets.loadOlder()
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 401) {
      await returnToSignIn(router)
      return
    }
    olderError.value = errorMessage(caught)
  } finally {
    loadingOlder.value = false
  }
}

async function signOut(): Promise<void> {
  await leave(() => auth.signOut())
}

// Every session this user has, this one included (frontend#36, API repo api#60).
async function signOutEverywhere(): Promise<void> {
  await leave(() => auth.signOutEverywhere())
}

async function leave(signingOut: () => Promise<void>): Promise<void> {
  signOutError.value = null
  try {
    await signingOut()
    tickets.clear()
    await router.push({ name: 'sign-in' })
  } catch (caught) {
    signOutError.value = errorMessage(caught)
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
        <button type="button" @click="signOutEverywhere">Sign out everywhere</button>
      </p>
      <p v-if="signOutError" role="alert">{{ signOutError }}</p>
      <nav><RouterLink :to="{ name: 'team' }">Team</RouterLink></nav>
    </header>

    <section aria-labelledby="tickets-heading">
      <h2 id="tickets-heading">Tickets</h2>
      <p><RouterLink :to="{ name: 'new-ticket' }">New ticket</RouterLink></p>
      <p v-if="status === 'loading'">Loading…</p>
      <p v-else-if="status === 'failed'" role="alert">{{ loadError }}</p>
      <p v-else-if="tickets.tickets.length === 0">No tickets yet.</p>
      <ul v-else>
        <li v-for="ticket in tickets.tickets" :key="ticket.id">
          <RouterLink :to="{ name: 'ticket', params: { id: ticket.id } }">{{
            ticket.subject
          }}</RouterLink>
          <!-- The " · "s keep them apart: Vue drops a line break between two elements. -->
          · {{ STATUS_LABELS[ticket.status] }} ·
          {{ ticket.assignee ? personLabel(ticket.assignee) : 'Unassigned' }} ·
          <time :datetime="ticket.created_at">{{ formatDateTime(ticket.created_at) }}</time>
        </li>
      </ul>
      <!-- Only while older tickets exist: the API says so with next_before. -->
      <template v-if="status === 'ready' && tickets.nextBefore !== null">
        <p>
          <button type="button" :disabled="loadingOlder" @click="loadOlderTickets">
            {{ loadingOlder ? 'Loading…' : 'Load older tickets' }}
          </button>
        </p>
        <p v-if="olderError" role="alert">{{ olderError }}</p>
      </template>
    </section>
  </main>
</template>

<style scoped>
/* The header bar: the company's name on the left, who's signed in on the right, then the nav */
header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2) var(--space-3);
  margin-bottom: var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--color-line);
}

header h1 {
  margin: 0 auto 0 0;
}

header p {
  margin: 0;
}

header p:not([role]) {
  color: var(--color-muted);
}

/* Vue drops the space between the two buttons, written on separate lines. (Not a shared rule:
   CSS's "+" ignores text, so it would also widen "Resend · Cancel" on the team page.) */
header button + button {
  margin-left: var(--space-2);
}

/* A sign-out error gets its own line */
header p[role='alert'],
header nav {
  flex-basis: 100%;
}
</style>
