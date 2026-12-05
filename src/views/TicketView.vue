<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import {
  ApiError,
  errorMessage,
  type Customer,
  type MessageAuthor,
  type TicketChanges,
  type TicketDetail,
  type TicketStatus,
  type User,
} from '@/api'
import { formatDateTime, personLabel, STATUS_LABELS } from '@/format'
import { returnToSignIn } from '@/session'
import { usePeopleStore } from '@/stores/people'
import { useTicketsStore } from '@/stores/tickets'

// One ticket and its conversation (frontend#31), at /tickets/:id.
const route = useRoute()
const router = useRouter()
const tickets = useTicketsStore()
const people = usePeopleStore()

// 'loading' on every visit, so a ticket from before is never shown as current.
const status = ref<'loading' | 'ready' | 'failed'>('loading')
const ticket = ref<TicketDetail | null>(null)
const loadError = ref<string | null>(null)

// The reply form (frontend#32).
const replyBody = ref('')
const sending = ref(false)
const replyError = ref<string | null>(null)
const replySent = ref(false)

// Status and assignee (frontend#33). team is the company's people for the assignee picker; null
// until they load, or if they can't, when the assignee shows as text with teamError.
const team = ref<User[] | null>(null)
const teamError = ref<string | null>(null)
const saving = ref(false)
const changeError = ref<string | null>(null)
const changeSaved = ref(false)

// Vue Router keeps this screen when only the id changes, so watch the id rather than load once on
// mount. Only the newest request may fill the screen: a slow answer for the previous id is ignored.
let latestRequest = 0

watch(
  () => route.params.id,
  (id) => {
    if (typeof id === 'string') {
      void loadTicket(id)
    }
  },
  { immediate: true },
)

async function loadTicket(id: string): Promise<void> {
  const request = ++latestRequest
  status.value = 'loading'
  ticket.value = null
  loadError.value = null
  // A draft belongs to the ticket it was typed on, never the next one.
  replyBody.value = ''
  replyError.value = null
  replySent.value = false
  team.value = null
  teamError.value = null
  changeError.value = null
  changeSaved.value = false
  void loadTeam(request)
  try {
    const loaded = await tickets.fetchOne(id)
    if (request !== latestRequest) {
      return
    }
    ticket.value = loaded
    status.value = 'ready'
  } catch (caught) {
    if (request !== latestRequest) {
      return
    }
    if (caught instanceof ApiError && caught.status === 401) {
      await returnToSignIn(router)
      return
    }
    // A 404 lands here too, with the API's "That ticket doesn't exist." The API gives the same
    // answer for another company's ticket, so this screen can't tell them apart either.
    loadError.value = errorMessage(caught)
    status.value = 'failed'
  }
}

// Loaded beside the ticket. If it fails, the ticket still shows, and status can still change.
async function loadTeam(request: number): Promise<void> {
  try {
    const loaded = await people.fetchAll()
    if (request === latestRequest) {
      team.value = loaded
    }
  } catch (caught) {
    if (request !== latestRequest) {
      return
    }
    if (caught instanceof ApiError && caught.status === 401) {
      await returnToSignIn(router)
      return
    }
    teamError.value = errorMessage(caught)
  }
}

function changeStatus(event: Event): void {
  const select = event.target as HTMLSelectElement
  void saveChange({ status: select.value as TicketStatus })
}

function changeAssignee(event: Event): void {
  const select = event.target as HTMLSelectElement
  void saveChange({ assignee_id: select.value === '' ? null : Number(select.value) })
}

function assigneeValue(detail: TicketDetail): string {
  return detail.assignee ? String(detail.assignee.id) : ''
}

// Saves one change as soon as it's picked. On failure the select goes back to the saved value by
// itself: the screen redraws (saving and the error change), and Vue always checks a bound value
// against what's on the page and resets it.
async function saveChange(changes: TicketChanges): Promise<void> {
  const current = ticket.value
  if (!current) {
    return
  }
  saving.value = true
  changeError.value = null
  changeSaved.value = false
  try {
    const saved = await tickets.update(String(current.id), changes)
    // Moved to another ticket meanwhile: this one is saved, but it isn't on screen.
    if (ticket.value?.id !== current.id) {
      return
    }
    current.status = saved.status
    current.assignee = saved.assignee
    changeSaved.value = true
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 401) {
      await returnToSignIn(router)
      return
    }
    if (ticket.value?.id === current.id) {
      changeError.value = errorMessage(caught)
    }
  } finally {
    saving.value = false
  }
}

async function sendReply(): Promise<void> {
  const current = ticket.value
  if (!current) {
    return
  }
  sending.value = true
  replyError.value = null
  replySent.value = false
  try {
    const message = await tickets.reply(String(current.id), replyBody.value)
    // The screen may have moved to another ticket meanwhile: the reply is saved, but it isn't
    // this ticket's, so it isn't shown here.
    if (ticket.value?.id !== current.id) {
      return
    }
    current.messages.push(message)
    replyBody.value = ''
    replySent.value = true
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 401) {
      await returnToSignIn(router)
      return
    }
    if (ticket.value?.id === current.id) {
      // The text stays in the box, so nothing typed is lost.
      replyError.value = errorMessage(caught)
    }
  } finally {
    sending.value = false
  }
}

function customerLabel(customer: Customer): string {
  return customer.name ? `${customer.name} <${customer.email_address}>` : customer.email_address
}

function authorLabel(author: MessageAuthor): string {
  return author.type === 'agent' ? `${author.email_address} (agent)` : customerLabel(author)
}
</script>

<template>
  <main>
    <p><RouterLink :to="{ name: 'home' }">← All tickets</RouterLink></p>

    <p v-if="status === 'loading'">Loading…</p>
    <p v-else-if="status === 'failed'" role="alert">{{ loadError }}</p>
    <article v-else-if="ticket">
      <h1>{{ ticket.subject }}</h1>
      <p>
        From {{ customerLabel(ticket.customer) }}, opened
        <time :datetime="ticket.created_at">{{ formatDateTime(ticket.created_at) }}</time>
      </p>

      <section aria-label="Status and assignee">
        <label>
          Status
          <select name="status" :value="ticket.status" :disabled="saving" @change="changeStatus">
            <option v-for="(label, value) in STATUS_LABELS" :key="value" :value="value">
              {{ label }}
            </option>
          </select>
        </label>
        <label v-if="team">
          Assignee
          <select
            name="assignee"
            :value="assigneeValue(ticket)"
            :disabled="saving"
            @change="changeAssignee"
          >
            <option value="">Unassigned</option>
            <option v-for="person in team" :key="person.id" :value="String(person.id)">
              {{ personLabel(person) }}
            </option>
          </select>
        </label>
        <p v-else>
          Assignee: {{ ticket.assignee ? personLabel(ticket.assignee) : 'Unassigned' }}
          <span v-if="teamError" role="alert">({{ teamError }})</span>
        </p>
        <p v-if="changeError" role="alert">{{ changeError }}</p>
        <p v-if="changeSaved" role="status">Saved.</p>
      </section>

      <section aria-labelledby="conversation-heading">
        <h2 id="conversation-heading">Conversation</h2>
        <p v-if="ticket.messages.length === 0">No messages yet.</p>
        <ol v-else>
          <li v-for="message in ticket.messages" :key="message.id">
            <p>
              <!-- The " · " keeps them apart: Vue drops a line break between two elements. -->
              <strong>{{ authorLabel(message.author) }}</strong> ·
              <time :datetime="message.created_at">{{ formatDateTime(message.created_at) }}</time>
            </p>
            <!-- Text, never HTML: Vue escapes it, so markup in an email is shown, not run. -->
            <p class="body">{{ message.body }}</p>
          </li>
        </ol>
      </section>

      <form aria-labelledby="reply-heading" @submit.prevent="sendReply">
        <h2 id="reply-heading">Reply</h2>
        <label>
          Your reply
          <textarea v-model="replyBody" name="body" rows="6" required @input="replySent = false" />
        </label>
        <p>The customer gets this by email.</p>
        <p v-if="replyError" role="alert">{{ replyError }}</p>
        <p v-if="replySent" role="status">Reply sent.</p>
        <button type="submit" :disabled="sending">Send reply</button>
      </form>
    </article>
  </main>
</template>

<style scoped>
/* The opening line: who it's from and when */
article > p:first-of-type {
  color: var(--color-muted);
}

/* Status and assignee: one bar, the two selects side by side, wrapping on a phone */
section[aria-label='Status and assignee'] {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-3);
  padding: var(--space-3);
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: var(--radius);
}

section[aria-label='Status and assignee'] label,
section[aria-label='Status and assignee'] p {
  margin: 0;
}

section[aria-label='Status and assignee'] select {
  width: auto;
  max-width: 100%;
}

/* The conversation: one card per message */
ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-3);
}

ol > li {
  padding: var(--space-3);
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: var(--radius);
}

/* Who wrote it and when */
ol > li > p:first-child {
  margin-bottom: var(--space-2);
  color: var(--color-muted);
  font-size: var(--text-small);
}

ol > li strong {
  color: var(--color-text);
}

/* Keep the email's own line breaks and indentation, and still wrap long lines. */
.body {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* The reply form: set apart from the conversation, and as wide as it */
form {
  max-width: none;
  margin-top: var(--space-5);
}
</style>
