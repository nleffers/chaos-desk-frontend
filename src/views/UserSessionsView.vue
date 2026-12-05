<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { ApiError, errorMessage, type User, type UserSession } from '@/api'
import { browserLabel, formatDateTime } from '@/format'
import { returnToSignIn } from '@/session'
import { useAuthStore } from '@/stores/auth'
import { usePeopleStore } from '@/stores/people'

// One person's signed-in sessions, for admins (frontend#36, API repo api#60): where and when each
// one is signed in, End for one, End all. An agent who opens the address gets the API's 403
// message.
const auth = useAuthStore()
const people = usePeopleStore()
const route = useRoute()
const router = useRouter()

const userId = computed(() => Number(route.params.userId))
const isMe = computed(() => userId.value === auth.user?.id)

// For the heading only: the sessions don't name their person. Without it the page still works.
const person = ref<User | null>(null)
const sessions = ref<UserSession[]>([])
const status = ref<'loading' | 'ready' | 'failed'>('loading')
const loadError = ref<string | null>(null)
const notice = ref<string | null>(null)
const actionError = ref<string | null>(null)
const busy = ref(false)

const heading = computed(() =>
  person.value ? `Sessions for ${person.value.email_address}` : 'Sessions',
)

onMounted(() => {
  void loadPerson()
  void loadSessions()
})

async function sessionEnded(caught: unknown): Promise<boolean> {
  if (caught instanceof ApiError && caught.status === 401) {
    await returnToSignIn(router)
    return true
  }
  return false
}

async function loadPerson(): Promise<void> {
  try {
    person.value = (await people.fetchAll()).find((p) => p.id === userId.value) ?? null
  } catch {
    // The heading falls back to "Sessions"; the list below reports its own problems.
  }
}

async function loadSessions(): Promise<void> {
  status.value = 'loading'
  try {
    sessions.value = await people.fetchSessions(userId.value)
    status.value = 'ready'
  } catch (caught) {
    if (await sessionEnded(caught)) return
    // e.g. "Only an admin can do that." for an agent, or "That session doesn't exist." for someone
    // who isn't in the company.
    loadError.value = errorMessage(caught)
    status.value = 'failed'
  }
}

// Ending the session this browser is using signs us out, so that asks first.
const SIGNS_YOU_OUT = 'This signs you out here. Continue?'

async function end(session: UserSession): Promise<void> {
  if (session.current && !window.confirm(SIGNS_YOU_OUT)) return
  await act(async () => {
    await people.endSession(userId.value, session.id)
    if (session.current) return returnToSignIn(router)
    notice.value = 'Session ended. That browser is signed out on its next request.'
    await loadSessions()
  })
}

async function endAll(): Promise<void> {
  const includesThisOne = sessions.value.some((s) => s.current)
  if (includesThisOne && !window.confirm(SIGNS_YOU_OUT)) return
  await act(async () => {
    await people.endAllSessions(userId.value)
    if (includesThisOne) return returnToSignIn(router)
    notice.value = 'All sessions ended. Each browser is signed out on its next request.'
    await loadSessions()
  })
}

// A 404 means the session (or the person) has already gone, so the list is reloaded to match.
async function act(action: () => Promise<void>): Promise<void> {
  busy.value = true
  notice.value = null
  actionError.value = null
  try {
    await action()
  } catch (caught) {
    if (await sessionEnded(caught)) return
    actionError.value = errorMessage(caught)
    if (caught instanceof ApiError && caught.status === 404) {
      await loadSessions()
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main>
    <p><RouterLink :to="{ name: 'team' }">← Team</RouterLink></p>
    <h1>{{ heading }}</h1>
    <p v-if="isMe">This includes the browser you're using now.</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="actionError" role="alert">{{ actionError }}</p>

    <p v-if="status === 'loading'">Loading…</p>
    <p v-else-if="status === 'failed'" role="alert">{{ loadError }}</p>
    <p v-else-if="sessions.length === 0">No signed-in sessions.</p>
    <template v-else>
      <ul>
        <li v-for="session in sessions" :key="session.id">
          <!-- The " · "s keep them apart: Vue drops a line break between two elements. -->
          <span :title="session.user_agent ?? ''">{{ browserLabel(session.user_agent) }}</span>
          <template v-if="session.current"> (this session)</template>
          · {{ session.ip_address ?? 'unknown address' }} · signed in
          <time :datetime="session.created_at">{{ formatDateTime(session.created_at) }}</time>
          · last seen
          <time :datetime="session.last_seen_at">{{ formatDateTime(session.last_seen_at) }}</time>
          ·
          <button type="button" :disabled="busy" @click="end(session)">End</button>
        </li>
      </ul>
      <button type="button" :disabled="busy" @click="endAll">End all</button>
    </template>
  </main>
</template>
