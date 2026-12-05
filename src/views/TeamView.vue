<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { ApiError, errorMessage, type Invitation, type Role, type User } from '@/api'
import { formatDateTime, personLabel } from '@/format'
import { returnToSignIn } from '@/session'
import { useAuthStore } from '@/stores/auth'
import { usePeopleStore } from '@/stores/people'

// The company's people, and for admins, invitations (frontend#34, API repo api#57) and role
// changes and deactivation (frontend#35, API repo api#59). Everyone sees the active people; only
// admins see the controls, pending invitations, the deactivated people and the invite form, so an
// agent's page never asks for what the API would refuse them (403).
const auth = useAuthStore()
const people = usePeopleStore()
const router = useRouter()

const isAdmin = computed(() => auth.user?.role === 'admin')

type Load = 'loading' | 'ready' | 'failed'

const team = ref<User[]>([])
const teamStatus = ref<Load>('loading')
const teamError = ref<string | null>(null)

const deactivated = ref<User[]>([])
const deactivatedStatus = ref<Load>('loading')
const deactivatedError = ref<string | null>(null)
// A role change, deactivation or reactivation that failed, e.g. the API's "A company needs at
// least one active admin."
const peopleError = ref<string | null>(null)

const invitations = ref<Invitation[]>([])
const invitationsStatus = ref<Load>('loading')
const invitationsError = ref<string | null>(null)

// What the last action did ("Invitation sent to …"), and a resend or cancel that failed.
const notice = ref<string | null>(null)
const actionError = ref<string | null>(null)
// A change is on its way (resend, cancel, a role, deactivate, reactivate): every button and select
// that makes one waits for it.
const busy = ref(false)

const emailAddress = ref('')
const role = ref<Role>('agent')
const inviteError = ref<string | null>(null)
const inviting = ref(false)

onMounted(() => {
  void loadTeam()
  if (isAdmin.value) {
    void loadInvitations()
    void loadDeactivated()
  }
})

// True when the session had ended (401): the app has gone back to sign-in.
async function sessionEnded(caught: unknown): Promise<boolean> {
  if (caught instanceof ApiError && caught.status === 401) {
    await returnToSignIn(router)
    return true
  }
  return false
}

async function loadTeam(): Promise<void> {
  teamStatus.value = 'loading'
  try {
    team.value = await people.fetchAll()
    teamStatus.value = 'ready'
  } catch (caught) {
    if (await sessionEnded(caught)) return
    teamError.value = errorMessage(caught)
    teamStatus.value = 'failed'
  }
}

async function loadDeactivated(): Promise<void> {
  deactivatedStatus.value = 'loading'
  try {
    deactivated.value = await people.fetchDeactivated()
    deactivatedStatus.value = 'ready'
  } catch (caught) {
    if (await sessionEnded(caught)) return
    deactivatedError.value = errorMessage(caught)
    deactivatedStatus.value = 'failed'
  }
}

async function loadInvitations(): Promise<void> {
  invitationsStatus.value = 'loading'
  try {
    invitations.value = await people.fetchInvitations()
    invitationsStatus.value = 'ready'
  } catch (caught) {
    if (await sessionEnded(caught)) return
    invitationsError.value = errorMessage(caught)
    invitationsStatus.value = 'failed'
  }
}

// By email address, as the API lists them.
function byEmailAddress(a: { email_address: string }, b: { email_address: string }): number {
  return a.email_address.localeCompare(b.email_address)
}

async function invite(): Promise<void> {
  inviting.value = true
  inviteError.value = null
  notice.value = null
  actionError.value = null
  try {
    const invitation = await people.invite(emailAddress.value, role.value)
    invitations.value = [...invitations.value, invitation].sort(byEmailAddress)
    notice.value = `Invitation sent to ${invitation.email_address}.`
    emailAddress.value = ''
    role.value = 'agent'
  } catch (caught) {
    if (await sessionEnded(caught)) return
    // "That email address is already in use.", say. The fields keep what was typed.
    inviteError.value = errorMessage(caught)
  } finally {
    inviting.value = false
  }
}

async function resend(invitation: Invitation): Promise<void> {
  await act(async () => {
    const updated = await people.resendInvitation(invitation.id)
    invitations.value = invitations.value.map((i) => (i.id === updated.id ? updated : i))
    notice.value = `A new link was sent to ${updated.email_address}. The old one no longer works.`
  })
}

async function cancel(invitation: Invitation): Promise<void> {
  await act(async () => {
    await people.cancelInvitation(invitation.id)
    invitations.value = invitations.value.filter((i) => i.id !== invitation.id)
    notice.value = `Invitation to ${invitation.email_address} cancelled.`
  })
}

function isMe(person: User): boolean {
  return person.id === auth.user?.id
}

// The select keeps showing the saved role: if the API refuses (the last admin, say), the redraw
// that shows the error puts it back.
async function changeRole(person: User, role: Role): Promise<void> {
  await actOnPeople(async () => {
    const updated = await people.changeRole(person.id, role)
    team.value = team.value.map((p) => (p.id === updated.id ? updated : p))
    notice.value = `${updated.email_address} is now ${role === 'admin' ? 'an admin' : 'an agent'}.`
    // Demoting yourself: re-read who's signed in, so the admin parts of this page go away.
    if (isMe(updated)) {
      await auth.fetchSession()
    }
  })
}

async function deactivate(person: User): Promise<void> {
  // Deactivating yourself ends your own session, so ask first.
  if (isMe(person) && !window.confirm('This signs you out everywhere. Deactivate yourself?')) {
    return
  }
  await actOnPeople(async () => {
    const updated = await people.deactivate(person.id)
    if (isMe(updated)) {
      await returnToSignIn(router)
      return
    }
    team.value = team.value.filter((p) => p.id !== updated.id)
    deactivated.value = [...deactivated.value, updated].sort(byEmailAddress)
    notice.value = `${updated.email_address} deactivated. They've been signed out everywhere.`
  })
}

async function reactivate(person: User): Promise<void> {
  await actOnPeople(async () => {
    const updated = await people.reactivate(person.id)
    deactivated.value = deactivated.value.filter((p) => p.id !== updated.id)
    team.value = [...team.value, updated].sort(byEmailAddress)
    notice.value = `${updated.email_address} reactivated. They can sign in again.`
  })
}

// The people changes share this. A 404 means the person moved on (deactivated, reactivated or
// gone elsewhere), so both lists are reloaded to match.
async function actOnPeople(action: () => Promise<void>): Promise<void> {
  busy.value = true
  notice.value = null
  peopleError.value = null
  actionError.value = null
  try {
    await action()
  } catch (caught) {
    if (await sessionEnded(caught)) return
    peopleError.value = errorMessage(caught)
    if (caught instanceof ApiError && caught.status === 404) {
      await Promise.all([loadTeam(), loadDeactivated()])
    }
  } finally {
    busy.value = false
  }
}

// Resend and cancel share this. A 404 means the invitation is gone (cancelled elsewhere, or
// accepted), so the list is reloaded to match.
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
      await loadInvitations()
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main>
    <p><RouterLink :to="{ name: 'home' }">← All tickets</RouterLink></p>
    <h1>Team</h1>
    <p v-if="notice" role="status">{{ notice }}</p>

    <section aria-labelledby="people-heading">
      <h2 id="people-heading">People</h2>
      <p v-if="teamStatus === 'loading'">Loading…</p>
      <p v-else-if="teamStatus === 'failed'" role="alert">
        Couldn't load the team: {{ teamError }}
      </p>
      <template v-else>
        <p v-if="peopleError" role="alert">{{ peopleError }}</p>
        <ul>
          <li v-for="person in team" :key="person.id">
            <template v-if="isAdmin">
              <!-- The " · "s keep them apart: Vue drops a line break between two elements. -->
              {{ person.email_address }} ·
              <select
                :value="person.role"
                :aria-label="`Role for ${person.email_address}`"
                :disabled="busy"
                @change="changeRole(person, ($event.target as HTMLSelectElement).value as Role)"
              >
                <option value="agent">Agent</option>
                <option value="admin">Admin</option>
              </select>
              ·
              <button type="button" :disabled="busy" @click="deactivate(person)">Deactivate</button>
              ·
              <RouterLink :to="{ name: 'user-sessions', params: { userId: person.id } }"
                >Sessions</RouterLink
              >
            </template>
            <template v-else>{{ personLabel(person) }}</template>
          </li>
        </ul>
      </template>
    </section>

    <template v-if="isAdmin">
      <section aria-labelledby="deactivated-heading">
        <h2 id="deactivated-heading">Deactivated</h2>
        <p v-if="deactivatedStatus === 'loading'">Loading…</p>
        <p v-else-if="deactivatedStatus === 'failed'" role="alert">
          Couldn't load the deactivated people: {{ deactivatedError }}
        </p>
        <p v-else-if="deactivated.length === 0">Nobody is deactivated.</p>
        <ul v-else>
          <li v-for="person in deactivated" :key="person.id">
            {{ personLabel(person) }} · deactivated
            <time v-if="person.deactivated_at" :datetime="person.deactivated_at">{{
              formatDateTime(person.deactivated_at)
            }}</time>
            ·
            <button type="button" :disabled="busy" @click="reactivate(person)">Reactivate</button>
          </li>
        </ul>
      </section>

      <section aria-labelledby="invitations-heading">
        <h2 id="invitations-heading">Pending invitations</h2>
        <p v-if="actionError" role="alert">{{ actionError }}</p>
        <p v-if="invitationsStatus === 'loading'">Loading…</p>
        <p v-else-if="invitationsStatus === 'failed'" role="alert">
          Couldn't load the invitations: {{ invitationsError }}
        </p>
        <p v-else-if="invitations.length === 0">No pending invitations.</p>
        <ul v-else>
          <li v-for="invitation in invitations" :key="invitation.id">
            <!-- The " · "s keep them apart: Vue drops a line break between two elements. -->
            {{ personLabel(invitation) }} · sent
            <time :datetime="invitation.invitation_sent_at">{{
              formatDateTime(invitation.invitation_sent_at)
            }}</time>
            ·
            <button type="button" :disabled="busy" @click="resend(invitation)">Resend</button>
            ·
            <button type="button" :disabled="busy" @click="cancel(invitation)">Cancel</button>
          </li>
        </ul>
      </section>

      <section aria-labelledby="invite-heading">
        <h2 id="invite-heading">Invite someone</h2>
        <form @submit.prevent="invite">
          <label>
            Email address
            <input
              v-model="emailAddress"
              name="email_address"
              type="email"
              autocomplete="off"
              required
            />
          </label>
          <label>
            Role
            <select v-model="role" name="role">
              <option value="agent">Agent</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <p>They get an email with a link to choose a password. The link works for 7 days.</p>
          <p v-if="inviteError" role="alert">{{ inviteError }}</p>
          <button type="submit" :disabled="inviting">Send invitation</button>
        </form>
      </section>
    </template>
  </main>
</template>
