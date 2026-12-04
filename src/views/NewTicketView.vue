<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { ApiError, errorMessage, type NewTicket, type User } from '@/api'
import { personLabel } from '@/format'
import { returnToSignIn } from '@/session'
import { usePeopleStore } from '@/stores/people'
import { useTicketsStore } from '@/stores/tickets'

// An agent opens a ticket for a customer (frontend#33, API repo api#56). The API emails the first
// message to the customer.
const router = useRouter()
const tickets = useTicketsStore()
const people = usePeopleStore()

const customerEmailAddress = ref('')
const customerName = ref('')
const subject = ref('')
const body = ref('')
// '' is "Unassigned": the ticket starts with nobody unless someone is picked.
const assigneeId = ref('')

// The company's people for the assignee picker; if they can't load, the ticket starts unassigned.
const team = ref<User[]>([])
const teamError = ref<string | null>(null)
const error = ref<string | null>(null)
const submitting = ref(false)

onMounted(loadTeam)

async function loadTeam(): Promise<void> {
  try {
    team.value = await people.fetchAll()
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 401) {
      await returnToSignIn(router)
      return
    }
    teamError.value = errorMessage(caught)
  }
}

async function submit(): Promise<void> {
  submitting.value = true
  error.value = null
  const fields: NewTicket = {
    customer_email_address: customerEmailAddress.value,
    customer_name: customerName.value,
    subject: subject.value,
    body: body.value,
  }
  if (assigneeId.value !== '') {
    fields.assignee_id = Number(assigneeId.value)
  }
  try {
    const created = await tickets.create(fields)
    await router.push({ name: 'ticket', params: { id: created.id } })
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 401) {
      await returnToSignIn(router)
      return
    }
    // Every problem the API found, at once. The fields keep what was typed.
    error.value = errorMessage(caught)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <main>
    <p><RouterLink :to="{ name: 'home' }">← All tickets</RouterLink></p>
    <h1>New ticket</h1>
    <form @submit.prevent="submit">
      <label>
        Customer email address
        <input v-model="customerEmailAddress" name="customer_email_address" type="email" required />
      </label>
      <label>
        Customer name (optional)
        <input v-model="customerName" name="customer_name" type="text" />
      </label>
      <label>
        Subject
        <input v-model="subject" name="subject" type="text" required />
      </label>
      <label>
        Message
        <textarea v-model="body" name="body" rows="6" required />
      </label>
      <label>
        Assignee
        <select v-model="assigneeId" name="assignee">
          <option value="">Unassigned</option>
          <option v-for="person in team" :key="person.id" :value="String(person.id)">
            {{ personLabel(person) }}
          </option>
        </select>
      </label>
      <p v-if="teamError" role="alert">Couldn't load the team: {{ teamError }}</p>
      <p>The customer gets this message by email.</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="submitting">Create ticket</button>
    </form>
  </main>
</template>
