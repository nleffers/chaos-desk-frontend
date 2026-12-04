<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { ApiError, errorMessage, type Invitation, type Role, type User } from '@/api'
import { formatDateTime, personLabel } from '@/format'
import { returnToSignIn } from '@/session'
import { useAuthStore } from '@/stores/auth'
import { usePeopleStore } from '@/stores/people'

// The company's people, and for admins, invitations (frontend#34, API repo api#57). Everyone sees
// the active people; only admins see pending invitations and the invite form, so an agent's page
// never asks for them (the API would answer 403).
const auth = useAuthStore()
const people = usePeopleStore()
const router = useRouter()

const isAdmin = computed(() => auth.user?.role === 'admin')

type Load = 'loading' | 'ready' | 'failed'

const team = ref<User[]>([])
const teamStatus = ref<Load>('loading')
const teamError = ref<string | null>(null)

const invitations = ref<Invitation[]>([])
const invitationsStatus = ref<Load>('loading')
const invitationsError = ref<string | null>(null)

// What the last action did ("Invitation sent to …"), and a resend or cancel that failed.
const notice = ref<string | null>(null)
const actionError = ref<string | null>(null)
// A resend or cancel is on its way: every Resend and Cancel button waits for it.
const busy = ref(false)

const emailAddress = ref('')
const role = ref<Role>('agent')
const inviteError = ref<string | null>(null)
const inviting = ref(false)

onMounted(() => {
  void loadTeam()
  if (isAdmin.value) {
    void loadInvitations()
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
function byEmailAddress(a: Invitation, b: Invitation): number {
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
      <ul v-else>
        <li v-for="person in team" :key="person.id">{{ personLabel(person) }}</li>
      </ul>
    </section>

    <template v-if="isAdmin">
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
