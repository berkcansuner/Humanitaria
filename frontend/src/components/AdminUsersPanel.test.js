import { describe, it, expect, afterEach, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import AdminUsersPanel from './AdminUsersPanel.vue'
import { i18n } from '../i18n/index.js'
import { listUsers } from '../utils/adminApi.js'

vi.mock('../utils/adminApi.js', () => ({ listUsers: vi.fn() }))

let app
let host

const settle = async () => {
  await new Promise((r) => setTimeout(r))
  await nextTick()
}

async function mount(total) {
  vi.mocked(listUsers).mockImplementation(async ({ offset, limit }) => ({
    users: Array.from({ length: Math.min(limit, total - offset) }, (_, i) => ({
      id: `u-${offset + i}`,
      name: `User ${offset + i + 1}`,
      email: `user${offset + i + 1}@example.org`,
      auth_provider: 'password',
      is_admin: false,
      created_at: '2026-11-01T09:00:00Z',
      last_login: null,
    })),
    total,
  }))
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp(AdminUsersPanel)
  app.use(i18n).mount(host)
  await settle()
}

const lastRequest = () => vi.mocked(listUsers).mock.calls.at(-1)[0]
const button = (group, n) =>
  [...host.querySelectorAll(`${group} .pager-num`)].find((b) => b.textContent.trim() === String(n))

afterEach(() => {
  app.unmount()
  host.remove()
})

describe('AdminUsersPanel paging', () => {
  it('pages through a long list with the numbered pager', async () => {
    await mount(430)
    expect(lastRequest()).toMatchObject({ offset: 0, limit: 50 })
    button('.pager-pages', 9).click()
    await settle()
    expect(lastRequest()).toMatchObject({ offset: 400, limit: 50 })
    expect(host.querySelectorAll('tbody tr')).toHaveLength(30)
  })

  it('keeps the first row on screen when the page size changes', async () => {
    await mount(430)
    button('.pager-pages', 3).click() // rows 101-150
    await settle()
    button('.pager-size', 25).click()
    await settle()
    expect(lastRequest()).toMatchObject({ offset: 100, limit: 25 })
    expect(button('.pager-pages', 5).getAttribute('aria-current')).toBe('page')
  })

  it('shows no pager for a list that fits the smallest page', async () => {
    await mount(6)
    expect(host.querySelectorAll('tbody tr')).toHaveLength(6)
    expect(host.querySelector('.pager')).toBeNull()
  })
})
