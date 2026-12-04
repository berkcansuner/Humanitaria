<template>
  <div class="chat">
    <p class="sr-only" role="status" aria-live="polite">{{ announcementText }}</p>
    <CitePreview :root="messagesContainer" />
    <div
      ref="messagesContainer"
      class="messages"
      role="log"
      aria-live="off"
      :aria-label="t('chat.log')"
      @click="onCiteClick"
      @keydown="onCiteKeydown"
    >
      <template v-if="isLoadingMessages">
        <div
          v-for="n in 3"
          :key="'msk-' + n"
          :class="['message', n % 2 ? 'assistant' : 'user']"
          aria-hidden="true"
        >
          <div class="message-row">
            <div class="message-bubble msg-skeleton">
              <span class="skeleton skel-line"></span>
              <span class="skeleton skel-line short"></span>
            </div>
          </div>
        </div>
      </template>
      <EmptyState v-else-if="messages.length === 0" @select="sendMessage({ text: $event })" />
      <div
        v-for="(msg, idx) in messages"
        :key="idx"
        :class="['message', msg.role]"
        role="article"
        :aria-label="msg.role === 'user' ? t('chat.yourMessage') : t('chat.assistantMessage')"
      >
        <div class="message-row">
          <div :class="['message-bubble', { editing: editingIndex === idx }]">
            <template
              v-if="msg.role === 'assistant' && !msg.content && !msg.error && !msg.clarification"
            >
              <div class="typing-indicator" role="status">
                <span class="skeleton skel-line" aria-hidden="true"></span>
                <span class="skeleton skel-line short" aria-hidden="true"></span>
                <span class="sr-only">{{ t('chat.generating') }}</span>
              </div>
            </template>
            <template v-else>
              <div v-if="editingIndex === idx" class="edit-box">
                <textarea
                  ref="editTextarea"
                  v-model="editText"
                  class="edit-textarea"
                  rows="3"
                  :aria-label="t('chat.edit.label')"
                  @keydown.esc="cancelEdit"
                  @keydown.enter.exact.prevent="saveEdit"
                ></textarea>
                <div class="edit-actions">
                  <button type="button" class="edit-cancel" @click="cancelEdit">
                    {{ t('common.cancel') }}
                  </button>
                  <button type="button" class="edit-save" @click="saveEdit">
                    {{ t('chat.edit.save') }}
                  </button>
                </div>
              </div>
              <template v-else>
                <div
                  class="message-content"
                  v-html="renderMarkdown(msg.content, msg.sources)"
                ></div>
                <div v-if="msg.error" class="error-banner">
                  <AlertCircle :size="16" class="error-icon" />
                  <span class="error-text">{{ errorText(msg.error) }}</span>
                  <!-- The failed answer is the last turn: resend its question in place
                       (same path as Regenerate), instead of making the user retype it. -->
                  <button
                    v-if="idx === messages.length - 1 && !loading"
                    type="button"
                    class="retry-btn"
                    @click="regenerate"
                  >
                    <RotateCcw :size="14" aria-hidden="true" />
                    {{ t('common.tryAgain') }}
                  </button>
                </div>
                <SuggestionCardIsland
                  v-if="msg.clarification && !msg.clarification.resolved"
                  :clarification="msg.clarification"
                  @apply="onSuggestionApply(msg, $event)"
                  @dismiss="onSuggestionDismiss(msg)"
                />
                <SourceList v-if="msg.sources" :sources="msg.sources" />
              </template>
            </template>
          </div>
          <!-- Under the bubble, as on Claude: the bubble hugs its text instead of
               holding an invisible row for the hover actions. -->
          <MessageActions
            v-if="
              msg.content &&
              !msg.error &&
              editingIndex !== idx &&
              !(loading && idx === messages.length - 1)
            "
            :role="msg.role"
            :content="msg.content"
            :sources="msg.role === 'assistant' ? msg.sources : null"
            :can-regenerate="idx === messages.length - 1"
            @regenerate="regenerate"
            @edit="startEdit(idx)"
          />
        </div>
      </div>
    </div>
    <form class="input-area" @submit.prevent="sendMessage">
      <textarea
        ref="chatInput"
        v-model="input"
        rows="1"
        class="chat-input"
        :aria-label="t('chat.composer.label')"
        enterkeyhint="send"
        @input="autoGrow"
        @keydown.enter.exact.prevent="sendMessage"
      ></textarea>
      <button
        v-if="loading"
        type="button"
        class="send-btn stop-btn"
        :aria-label="t('chat.composer.stop')"
        @click="stopGenerating"
      >
        <Square :size="18" />
      </button>
      <button
        v-else
        type="submit"
        class="send-btn"
        :disabled="!input.trim()"
        :aria-label="t('chat.composer.send')"
      >
        <Send :size="20" />
      </button>
    </form>
  </div>
</template>

<script setup>
import {
  ref,
  computed,
  watch,
  nextTick,
  onMounted,
  onActivated,
  onBeforeUnmount,
  defineAsyncComponent,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Send, AlertCircle, Square, RotateCcw } from 'lucide-vue-next'
import SourceList from './SourceList.vue'
import EmptyState from './EmptyState.vue'
import MessageActions from './MessageActions.vue'
import CitePreview from './CitePreview.vue'
// The one intentional React island in this otherwise-Vue app: the clarification
// card (React + react-dom + lucide-react). Lazy-loaded so its runtime stays out
// of the initial bundle (only needed when a clarification is shown). Its CSS
// (react/SuggestionCard.css) is the reference for our focus-ring + reduced-motion
// conventions. A future Vue port would remove the second runtime.
const SuggestionCardIsland = defineAsyncComponent(() => import('./SuggestionCardIsland.vue'))
import { renderMarkdown } from '../utils/renderMarkdown.js'
import { parseSSE } from '../utils/parseSSE.js'
import { renumberCitations } from '../utils/renumberCitations.js'
import { revealSource, returnToCite, isValidSource } from '../utils/sources.js'
import { decorateCodeBlocks } from '../utils/codeCopy.js'
import { findLastUserIndex, lastServerIdBefore, planResend } from '../utils/conversationOps.js'
import { getMessages, truncateConversation } from '../utils/api.js'
import { handleSessionExpired } from '../utils/authStore.js'
import { prefillFor, takeStashedQuestion } from '../utils/askQuestion.js'
import { errorFromResponse, errorMessage } from '../utils/errorMessage.js'

const { t, locale } = useI18n()

// Each failure says what happened; the banner's "Try again" is the recovery.
// The free-tier server sleeps when idle, so the first request after a pause is
// the most likely to fail: say so instead of a generic "connection lost".
// A message's `error` is kept untranslated, { key } for these or { err } for a
// coded server error, and translated on render so it follows a language switch.
const ERROR_MESSAGES = {
  connection: { key: 'chat.errors.connection' },
  stream_interrupted: { key: 'chat.errors.streamInterrupted' },
  empty_response: { key: 'chat.errors.emptyResponse' },
  sse_parse: { key: 'chat.errors.sseParse' },
}

function errorText(error) {
  if (!error) return ''
  return error.key ? t(error.key) : errorMessage(error.err, t)
}

const props = defineProps({
  conversationId: { type: String, default: null },
})
const emit = defineEmits(['session'])

const messages = ref([])
const input = ref('')
const loading = ref(false) // a response is streaming
// One short screen-reader message per answer (the message list itself is silent).
// Stored as { key, n?, error? } and translated on render.
const announcement = ref(null)
const announcementText = computed(() => {
  const a = announcement.value
  if (!a) return ''
  if (a.error) return t(a.key, { error: errorText(a.error) })
  return a.n != null ? t(a.key, a.n) : t(a.key)
})

function announceAnswer(msg, stopped) {
  if (stopped) {
    announcement.value = { key: 'chat.announce.stopped' }
  } else if (msg.error) {
    announcement.value = { key: 'chat.announce.failed', error: msg.error }
  } else if (msg.clarification) {
    announcement.value = { key: 'chat.announce.clarification' }
  } else {
    const n = (msg.sources || []).filter(isValidSource).length
    announcement.value = n
      ? { key: 'chat.announce.readyWithSources', n }
      : { key: 'chat.announce.ready' }
  }
}
const isLoadingMessages = ref(false) // past conversation's history is being fetched
const sessionId = ref(null)
const messagesContainer = ref(null)
const chatInput = ref(null)
const controller = ref(null)
const editingIndex = ref(null)
const editText = ref('')
const editTextarea = ref(null)

async function sendMessage(opts = {}) {
  // opts.text  -> send this query instead of the composer's value
  // opts.silent -> don't add a visible user bubble (used for refined queries
  //                applied from the suggestion card)
  const text = (opts.text != null ? opts.text : input.value).trim()
  if (!text || loading.value) return

  if (!opts.silent) {
    messages.value.push({ role: 'user', content: text, error: null, serverId: null })
  }
  if (opts.text == null) {
    input.value = ''
    nextTick(autoGrow)
  }
  loading.value = true
  announcement.value = null
  let stopped = false

  const assistantMsg = {
    role: 'assistant',
    content: '',
    sources: null,
    error: null,
    clarification: null,
    serverId: null,
  }
  messages.value.push(assistantMsg)
  const msgIndex = messages.value.length - 1
  scrollToBottom()

  controller.value = new AbortController()
  try {
    const res = await fetch('/chat/stream', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: text,
        history: messages.value.slice(0, -1).map((m) => ({ role: m.role, content: m.content })),
        session_id: sessionId.value,
      }),
      signal: controller.value.signal,
    })
    if (!res.ok) {
      console.error(`API error: ${res.status} ${res.statusText} — POST /chat/stream`)
      // Session expired mid-conversation → bounce to login instead of showing a
      // generic connection error the user can't act on.
      if (res.status === 401) {
        handleSessionExpired()
        return
      }
      // A coded refusal (conversation limit, message too long, rate limit) says
      // why; anything else reads as the server not being reachable.
      const err = await errorFromResponse(res, '/chat/stream')
      assistantMsg.error = err.code ? { err } : ERROR_MESSAGES.connection
      messages.value[msgIndex] = { ...assistantMsg }
      return
    }

    const reader = res.body?.getReader()
    if (!reader) {
      assistantMsg.error = ERROR_MESSAGES.connection
      messages.value[msgIndex] = { ...assistantMsg }
      return
    }
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split(/\r?\n\r?\n/)
      buffer = parts.pop()

      for (const part of parts) {
        if (!part.trim()) continue
        const sse = parseSSE(part)
        if (!sse) continue

        if (sse.event === 'token') {
          try {
            const data = JSON.parse(sse.data)
            assistantMsg.content += data.content
            messages.value[msgIndex] = { ...assistantMsg }
            scrollToBottom()
          } catch (e) {
            console.error('SSE token parse error:', e, sse.data)
          }
        } else if (sse.event === 'sources') {
          try {
            const data = JSON.parse(sse.data)
            // The answer is fully streamed by the time sources arrive, so we can
            // renumber the cited [n] markers and the source list to a contiguous
            // 1..M sequence (the backend keeps original retrieval positions).
            const { content, sources } = renumberCitations(assistantMsg.content, data.sources)
            assistantMsg.content = content
            assistantMsg.sources = sources
            messages.value[msgIndex] = { ...assistantMsg }
          } catch (e) {
            console.error('SSE sources parse error:', e, sse.data)
          }
        } else if (sse.event === 'clarification') {
          try {
            const data = JSON.parse(sse.data)
            assistantMsg.clarification = { ...data, resolved: false }
            messages.value[msgIndex] = { ...assistantMsg }
          } catch (e) {
            console.error('SSE clarification parse error:', e, sse.data)
          }
        } else if (sse.event === 'session') {
          try {
            const data = JSON.parse(sse.data)
            // Set our own id BEFORE notifying the parent so the conversationId
            // watcher sees newId === sessionId and skips a redundant reload.
            sessionId.value = data.session_id
            emit('session', data.session_id)
          } catch (e) {
            console.error('SSE session parse error:', e, sse.data)
          }
        } else if (sse.event === 'persisted') {
          try {
            const data = JSON.parse(sse.data)
            // Tag the just-saved messages with their server ids so Edit/
            // Regenerate can target a precise truncate cut point.
            const lastUser = findLastUserIndex(messages.value)
            if (lastUser !== -1) messages.value[lastUser].serverId = data.user_id
            assistantMsg.serverId = data.assistant_id
            messages.value[msgIndex] = { ...assistantMsg }
          } catch (e) {
            console.error('SSE persisted parse error:', e, sse.data)
          }
        } else if (sse.event === 'error') {
          try {
            const data = JSON.parse(sse.data)
            console.error('SSE error event:', data.code, data.message)
            // The backend sends a code (busy / quota / generic) so the user knows
            // whether retrying can help; the 200 status keeps an unknown code
            // reading as "something went wrong", never as a network problem.
            assistantMsg.error = data.code
              ? { err: { code: data.code, status: res.status } }
              : ERROR_MESSAGES.sse_parse
            messages.value[msgIndex] = { ...assistantMsg }
          } catch (e) {
            console.error('SSE error parse error:', e, sse.data)
            assistantMsg.error = ERROR_MESSAGES.sse_parse
            messages.value[msgIndex] = { ...assistantMsg }
          }
        }
      }
    }

    // An error event already explains the empty answer — don't overwrite it
    // with the generic "no response" banner.
    if (!assistantMsg.content.trim() && !assistantMsg.clarification && !assistantMsg.error) {
      console.error('Empty response received from stream')
      assistantMsg.error = ERROR_MESSAGES.empty_response
      messages.value[msgIndex] = { ...assistantMsg }
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      stopped = true
      // User pressed Stop — keep whatever streamed so far with no error banner.
      // If nothing streamed yet, drop the empty assistant bubble.
      if (!assistantMsg.content.trim()) {
        messages.value.splice(msgIndex, 1)
      } else {
        messages.value[msgIndex] = { ...assistantMsg }
      }
      return
    }
    if (!assistantMsg.content) {
      console.error('Connection error:', err)
      assistantMsg.error = ERROR_MESSAGES.connection
    } else {
      console.warn('Stream interrupted after %d chars', assistantMsg.content.length)
      assistantMsg.error = ERROR_MESSAGES.stream_interrupted
    }
    messages.value[msgIndex] = { ...assistantMsg }
  } finally {
    controller.value = null
    loading.value = false
    announceAnswer(assistantMsg, stopped)
    scrollToBottom()
    // Add copy buttons to any code blocks now that the message is fully rendered
    // (decorateCodeBlocks is idempotent, so re-decorating the container is safe).
    nextTick(() => {
      decorateCodeBlocks(messagesContainer.value)
      chatInput.value?.focus()
    })
  }
}

function stopGenerating() {
  controller.value?.abort()
}

// Reveal a citation chip's source within the same message: open the collapsed
// sources ledger, mark the row and scroll to it. The chips are <a> elements
// injected by renderMarkdown().
function scrollToCitedSource(cite) {
  revealSource(cite.closest('.message'), cite.getAttribute('data-cite'), cite)
}

function onCiteClick(e) {
  const back = e.target.closest('.back-to-text')
  if (back) {
    returnToCite(back.closest('.message'))
    return
  }
  const cite = e.target.closest('.cite')
  if (!cite) return
  e.preventDefault()
  scrollToCitedSource(cite)
}

// Keyboard parity: the chips are focusable <a>s, but the scroll + highlight only
// ran on mouse click before — Enter/Space now triggers the same behavior.
function onCiteKeydown(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return
  const cite = e.target.closest?.('.cite')
  if (!cite) return
  e.preventDefault()
  scrollToCitedSource(cite)
}

async function resendFrom(targetIndex, text) {
  // Shared by Regenerate and Edit: drop the target user turn (and everything
  // after) on both the server and the client, then re-ask. The server truncate
  // keeps the conversation + window consistent so the re-sent turn isn't a
  // duplicate. keep_through is the last persisted message before the target.
  if (loading.value || targetIndex < 0) return
  let truncateOk = true
  if (sessionId.value) {
    try {
      await truncateConversation(sessionId.value, lastServerIdBefore(messages.value, targetIndex))
    } catch (e) {
      // A swallowed truncate failure would leave the server holding the old
      // turns while the client drops them — re-sending then duplicates the
      // turn on reload. Abort the resend and surface the error instead.
      console.error('Truncate failed:', e)
      truncateOk = false
    }
  }
  const plan = planResend(messages.value, targetIndex, truncateOk, ERROR_MESSAGES.connection)
  messages.value = plan.messages
  if (plan.resend) sendMessage({ text })
}

function regenerate() {
  const u = findLastUserIndex(messages.value)
  if (u === -1) return
  resendFrom(u, messages.value[u].content)
}

function startEdit(idx) {
  if (loading.value) return
  editingIndex.value = idx
  editText.value = messages.value[idx].content
  nextTick(() => {
    const el = Array.isArray(editTextarea.value) ? editTextarea.value[0] : editTextarea.value
    el?.focus()
  })
}

function cancelEdit() {
  editingIndex.value = null
}

function saveEdit() {
  const idx = editingIndex.value
  const text = editText.value.trim()
  editingIndex.value = null
  if (idx == null || !text) return
  resendFrom(idx, text)
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    if (messagesContainer.value) {
      messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight
    }
  })
}

// Grow the composer textarea with its content up to a few lines, then scroll
// internally. Reset to one line when the field is cleared after sending.
function autoGrow() {
  const el = chatInput.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = Math.min(el.scrollHeight, 168) + 'px'
}

// The landing ask field arrives as /app?q=... (or a sessionStorage copy): fill
// the composer once, never send, and drop only `q` from the URL so a refresh
// doesn't refill it.
const route = useRoute()
const router = useRouter()
function applyPrefill() {
  // Signup and Google sign-in drop `q`, so the landing ask also leaves a
  // sessionStorage copy; it is consumed here whether or not it is used.
  const question = prefillFor(input.value, route.query.q, takeStashedQuestion())
  if (question) {
    input.value = question
    nextTick(() => {
      autoGrow()
      chatInput.value?.focus()
    })
  }
  if (route.query.q === undefined) return
  const rest = { ...route.query }
  delete rest.q
  router.replace({ query: rest })
}
onMounted(applyPrefill)
// The chat screen is kept alive across screens (App.vue), so an ask from the
// landing page can arrive at a chat that is already mounted. The first
// activation comes with the mount, which has already filled the composer.
let firstActivation = true
onActivated(() => {
  if (firstActivation) {
    firstActivation = false
    return
  }
  applyPrefill()
})
// Unmounting (signing out drops the kept screen) stops a streaming answer.
onBeforeUnmount(() => controller.value?.abort())

function onSuggestionApply(msg, values) {
  msg.clarification.resolved = true
  messages.value[messages.value.indexOf(msg)] = { ...msg }
  const lastUserMsg = [...messages.value].reverse().find((m) => m.role === 'user')
  const originalQuery = lastUserMsg ? lastUserMsg.content : ''
  const enriched = (originalQuery + ' ' + values.join(' ')).trim()
  // Refine the search silently — no second user bubble with the raw query.
  sendMessage({ text: enriched, silent: true })
}

function onSuggestionDismiss(msg) {
  msg.clarification.resolved = true
  messages.value[messages.value.indexOf(msg)] = { ...msg }
  nextTick(() => chatInput.value?.focus())
}

// React to conversation switches driven by the sidebar (via the conversationId
// prop). A null id means "new chat"; an id we already show is a no-op (this is
// also what keeps the freshly-created-conversation echo from reloading).
watch(
  () => props.conversationId,
  async (newId) => {
    if (newId === sessionId.value) return
    if (loading.value) controller.value?.abort()
    if (!newId) {
      messages.value = []
      sessionId.value = null
      return
    }
    try {
      isLoadingMessages.value = true
      messages.value = [] // drop stale history so only the skeleton shows while fetching
      const rows = await getMessages(newId)
      messages.value = rows.map((m) => {
        let content = m.content
        let sources = m.sources || null
        // Persisted answers keep the backend's original [n] numbering; renumber to
        // a contiguous 1..M (and drop dead markers) just like the live stream so a
        // reloaded conversation reads identically.
        if (m.role === 'assistant' && sources && sources.length) {
          ;({ content, sources } = renumberCitations(content, sources))
        }
        return { role: m.role, content, sources, error: null, clarification: null, serverId: m.id }
      })
      sessionId.value = newId
      nextTick(() => decorateCodeBlocks(messagesContainer.value))
    } catch (e) {
      console.error('Failed to load conversation:', e)
    } finally {
      isLoadingMessages.value = false
    }
  },
  // A conversation named in the URL is open from the start.
  { immediate: true },
)

// A language switch re-renders answers whose HTML depends on it (citation chip
// labels), which drops the injected code-copy buttons; the rest keep theirs in the
// old language. Re-decorate after that render: it adds what is missing and
// relabels the rest, never duplicating a button.
watch(locale, () => decorateCodeBlocks(messagesContainer.value), { flush: 'post' })
</script>

<style scoped>
.chat {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.messages {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-4) 0 var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  /* Text scrolling under the composer fades out instead of being cut off at its edge. */
  mask-image: linear-gradient(to bottom, #000 calc(100% - var(--space-5)), transparent);
}

.message {
  display: flex;
}

.message.user {
  justify-content: flex-end;
}

.message.assistant {
  justify-content: flex-start;
}

/* The bubble with its hover actions underneath. */
.message-row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  max-width: 80%;
}

/* Answers take the whole reading column. */
.message.assistant .message-row {
  max-width: 100%;
  flex: 1;
  min-width: 0;
  align-items: stretch;
}

.message.user .message-row {
  align-items: flex-end;
}

/* A question and its answer read as one pair: closer to each other than to the
   next question. */
.message.user + .message.assistant {
  margin-top: calc(-1 * var(--space-3));
}

@media (max-width: 640px) {
  .message-row {
    max-width: 92%;
    gap: var(--space-2);
  }
}

/* The question: a Deep Ink bubble with white text, its corner toward the asker
   left tight, as in the landing page's sample answer card. */
.message.user .message-bubble {
  padding: 11px 16px;
  background-color: var(--color-tertiary);
  color: var(--color-on-tertiary);
  border-radius: 14px 14px 4px 14px;
}

/* Markdown typed into a question stays legible on the ink. */
.message.user .message-content :deep(:is(code, pre)) {
  background-color: rgb(255 255 255 / 0.12);
  border-color: transparent;
}
.message.user .message-content :deep(a) {
  color: inherit;
  text-decoration: underline;
}

/* Editing a question: the field replaces the bubble. */
.message.user .message-bubble.editing {
  padding: 0;
  background: none;
  color: var(--color-text);
}

/* The answer: no box, it reads on the page ground like a report. */
.message.assistant .message-bubble {
  min-width: 0;
}

/* Message-history skeleton: neutral placeholder bubbles with shimmering lines,
   alternating sides to echo a real conversation. */
.msg-skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 150px;
}

.message.user .msg-skeleton,
.message.assistant .msg-skeleton {
  padding: var(--space-3) var(--space-4);
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 14px;
}

.skel-line {
  display: block;
  height: 11px;
  width: 240px;
  max-width: 52vw;
}

.skel-line.short {
  width: 55%;
}

.message-content {
  font-family: var(--font-body);
  font-size: 15px;
  line-height: 1.5;
  overflow-wrap: break-word;
}

/* Answer text as in the report reader: Geist 15px / 1.65, headings closer to the
   text they open than to the text before them. */
.message.assistant .message-content {
  line-height: 1.65;
  color: var(--color-text);
}

.message-content :deep(p) {
  margin: 0 0 0.9em;
}

.message-content :deep(p:last-child) {
  margin-bottom: 0;
}

.message-content :deep(h1),
.message-content :deep(h2) {
  font-family: var(--font-display);
  font-size: 1.1875rem;
  font-weight: 650;
  line-height: 1.3;
  letter-spacing: -0.015em;
  text-wrap: balance;
  margin: 1.7em 0 0.45em;
}

.message-content :deep(h3),
.message-content :deep(h4) {
  font-size: var(--text-base);
  font-weight: 650;
  line-height: 1.4;
  text-wrap: balance;
  margin: 1.5em 0 0.35em;
}

.message-content :deep(:is(h1, h2, h3, h4):first-child) {
  margin-top: 0;
}

.message-content :deep(strong) {
  font-weight: 650;
}

.message-content :deep(em) {
  font-style: italic;
}

.message-content :deep(ul),
.message-content :deep(ol) {
  margin: 0.3em 0 1em;
  padding-left: 1.25em;
}

.message-content :deep(li) {
  margin-bottom: 0.4em;
}

.message-content :deep(li::marker) {
  color: var(--color-muted);
}

.message-content :deep(code) {
  font-family: var(--font-mono);
  font-size: 0.88em;
  background-color: var(--color-code-bg);
  padding: 0.15em 0.35em;
  border-radius: var(--radius-sm);
}

.message-content :deep(pre) {
  background-color: var(--color-code-bg);
  border: 1px solid var(--color-border);
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  overflow-x: auto;
  margin: 0.8em 0 1.2em;
}

.message-content :deep(pre code) {
  background: none;
  padding: 0;
}

/* Quoted report text: set apart by a Cloud Ground fill and Slate Ink text rather
   than a thick colored side rule. */
.message-content :deep(blockquote) {
  margin: 0.8em 0 1.2em;
  padding: var(--space-3) var(--space-4);
  background-color: var(--color-surface-container-low);
  border-radius: var(--radius-lg);
  color: var(--color-text-secondary);
}

/* Tables as in the report reader: ruled rows on the page ground, the header on
   Cloud Ground, figures lined up. The .table-scroll frame keeps a wide one inside
   the column on a phone. */
.message-content :deep(.table-scroll) {
  margin: 0.8em 0 1.4em;
}

.message-content :deep(table) {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}

.message-content :deep(th),
.message-content :deep(td) {
  border-bottom: 1px solid var(--color-border);
  padding: 8px 12px;
  text-align: left;
  vertical-align: top;
}

.message-content :deep(th) {
  background-color: var(--color-surface-container-low);
  border-bottom-color: var(--color-border-strong);
  font-weight: 600;
  color: var(--color-text-secondary);
}

/* On a phone a column keeps room for a short phrase, and a last column of
   citation chips shrinks to them, so a four-column table fits at 390px. */
@media (max-width: 640px) {
  .message-content :deep(th),
  .message-content :deep(td) {
    min-width: 6em;
    padding: 8px 10px;
  }
  .message-content :deep(:is(th, td):last-child) {
    min-width: 0;
  }
}

.edit-box {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 280px;
}

.edit-textarea {
  width: 100%;
  padding: var(--space-3);
  font-family: var(--font-body);
  font-size: var(--text-base);
  color: var(--color-text);
  background-color: var(--color-surface);
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-md);
  outline: none;
  resize: vertical;
  line-height: 1.5;
}

.edit-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}

.edit-cancel,
.edit-save {
  padding: var(--space-2) var(--space-3);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  border-radius: var(--radius-full);
  cursor: pointer;
  border: 1px solid var(--color-border);
}

.edit-cancel {
  background-color: var(--color-surface);
  color: var(--color-text-secondary);
  border-radius: var(--radius-full);
}

.edit-save {
  background-color: var(--color-accent-container);
  color: var(--color-on-accent);
  border-color: var(--color-accent-container);
  font-weight: 600;
}

.edit-save:hover {
  background-color: var(--color-accent);
}

/* Error: a full hairline border tinted from the error color plus the alert
   icon, instead of a thick colored side rule. */
.error-banner {
  margin-top: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: 1px solid color-mix(in oklch, var(--color-error) 35%, transparent);
  background-color: var(--color-error-bg);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  color: var(--color-error);
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.error-text {
  flex: 1;
  min-width: 0;
}

.retry-btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-error);
  background: transparent;
  border: 1px solid color-mix(in oklch, var(--color-error) 45%, transparent);
  border-radius: var(--radius-full);
  cursor: pointer;
}

.retry-btn:hover {
  background-color: color-mix(in oklch, var(--color-error) 10%, transparent);
}

.error-icon {
  flex-shrink: 0;
}

/* Waiting for the first token: two shimmering placeholder lines (the shared
   .skeleton utility, stilled under reduced motion) instead of bouncing dots,
   so the wait reads as an answer forming rather than a generic chat bot. */
.typing-indicator {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-1) 0;
}

/* The composer is the landing page's ask field: a pill with a hairline border and
   a solid teal send button inside. It grows upward for a long message, and its
   corners stay soft at 28px once it is taller than one line. */
.input-area {
  display: flex;
  align-items: flex-end;
  gap: var(--space-2);
  padding: 6px 6px 6px 20px;
  border: 1px solid var(--color-border-strong);
  border-radius: 28px;
  background-color: var(--color-surface);
  transition: border-color 0.18s;
}

/* Focus is the border turning Brand Teal, with no ring around it: the composer
   fills its column to the edges, so a ring was cut off on three sides and read
   as a stray glow, and the field is in focus for most of a conversation. */
.input-area:focus-within {
  border-color: var(--color-accent);
}

.chat-input {
  flex: 1;
  display: block;
  min-height: 24px;
  margin-block: 10px;
  padding: 0;
  font-family: var(--font-body);
  font-size: 16px;
  line-height: 24px;
  border: none;
  background-color: transparent;
  color: var(--color-text);
  outline: none;
  resize: none;
  max-height: 168px;
  overflow-y: auto;
}

/* The whole composer shows focus (.input-area:focus-within); the textarea inside
   it draws none of the global text-field ring (style.css). */
.chat-input:focus-visible {
  box-shadow: none;
}

.send-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  background-color: var(--color-accent-container);
  color: var(--color-on-accent);
  border: none;
  border-radius: var(--radius-full);
  cursor: pointer;
  transition:
    background-color 0.18s,
    transform 0.15s;
}

.send-btn:hover:not(:disabled) {
  background-color: color-mix(in srgb, var(--color-accent-container) 86%, black);
  transform: translateY(-1px);
}

.send-btn:active:not(:disabled) {
  transform: scale(0.94);
}

.send-btn:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

/* Nothing to send yet: a neutral fill, not a faded teal that reads as broken. */
.send-btn:disabled {
  background-color: var(--color-surface-container-high);
  color: var(--color-muted);
  cursor: not-allowed;
}

.stop-btn {
  background-color: var(--color-tertiary);
  color: var(--color-on-tertiary);
}

.stop-btn:hover {
  background-color: var(--color-text-secondary);
  transform: translateY(-1px);
}

.spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
