import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createApp, nextTick } from 'vue'
import MessageActions from './MessageActions.vue'
import { i18n } from '../i18n/index.js'
import { setLocale } from '../i18n/locale.js'

let app
let host
async function mount(props) {
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp(MessageActions, { content: 'Text.', ...props })
  app.use(i18n)
  app.mount(host)
  await nextTick()
}
const bar = () => host.querySelector('.message-actions')
const labels = () =>
  [...host.querySelectorAll('.action-btn')].map((b) => b.getAttribute('aria-label'))

describe('MessageActions', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('en')
  })
  afterEach(() => {
    app.unmount()
    host.remove()
  })

  // User feedback 2026-12-04: copy and regenerate showed only while the pointer was
  // on the answer. Under an answer they are always there, at the right.
  it("keeps an answer's copy and regenerate in view, at the right", async () => {
    await mount({ role: 'assistant' })
    expect(labels()).toEqual(['Copy message', 'Regenerate response'])
    expect(bar().classList.contains('of-answer')).toBe(true)
  })

  it("leaves a question's copy and edit to show with the pointer", async () => {
    await mount({ role: 'user' })
    expect(labels()).toEqual(['Copy message', 'Edit message'])
    expect(bar().classList.contains('of-answer')).toBe(false)
  })
})
