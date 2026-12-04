<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { ApiError, errorMessage, type Customer, type MessageAuthor, type TicketDetail } from '@/api'
import { formatDateTime } from '@/format'
import { returnToSignIn } from '@/session'
import { useTicketsStore } from '@/stores/tickets'

// One ticket and its conversation (frontend#31), at /tickets/:id.
const route = useRoute()
const router = useRouter()
const tickets = useTicketsStore()

// 'loading' on every visit, so a ticket from before is never shown as current.
const status = ref<'loading' | 'ready' | 'failed'>('loading')
const ticket = ref<TicketDetail | null>(null)
const loadError = ref<string | null>(null)

// The reply form (frontend#32).
const replyBody = ref('')
const sending = ref(false)
const replyError = ref<string | null>(null)
const replySent = ref(false)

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
/* Keep the email's own line breaks and indentation, and still wrap long lines. */
.body {
  white-space: pre-wrap;
}
</style>
