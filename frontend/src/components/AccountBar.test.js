import { describe, it, expect, afterEach, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import AccountBar from './AccountBar.vue'
import AppRailLayout from './AppRailLayout.vue'
import { i18n } from '../i18n/index.js'
import { setLocale } from '../i18n/locale.js'

vi.mock('../utils/authStore.js', () => ({
  auth: { user: { name: 'Demo User', email: 'demo@example.org', is_admin: false }, ready: true },
  doLogout: vi.fn(),
}))
vi.mock('../utils/authApi.js', () => ({ updateLanguage: vi.fn() }))

let app
let host

async function mount(component, props) {
  const Blank = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['/', '/settings'].map((path) => ({ path, component: Blank })),
  })
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp(component, props)
  app.use(router).use(i18n)
  app.mount(host)
  await nextTick()
}

const account = () => host.querySelector('.avatar-btn')
const language = () => host.querySelector('.lang-btn')

afterEach(() => {
  app.unmount()
  host.remove()
  setLocale('en')
  localStorage.clear()
})

describe('AccountBar', () => {
  it('shows the account with its name and the language in a sidebar', async () => {
    await mount(AccountBar, { variant: 'sidebar' })
    expect(host.querySelector('.avatar').textContent).toBe('DU')
    expect(host.querySelector('.avatar-name').textContent).toBe('Demo User')
    // The name the button shows is the start of the name it is called by.
    expect(account().getAttribute('aria-label')).toBe('Demo User, Account menu')
    expect(language().textContent.trim()).toBe('EN')
    expect(host.querySelector('.lang-switcher').classList.contains('opens-above-end')).toBe(true)
  })

  it('shows the initials alone in the rail, still named in full', async () => {
    await mount(AccountBar, { variant: 'rail' })
    expect(account().textContent.trim()).toBe('DU')
    expect(account().getAttribute('aria-label')).toBe('Demo User, Account menu')
    expect(host.querySelector('.user-menu').classList.contains('opens-beside')).toBe(true)
    expect(host.querySelector('.lang-switcher').classList.contains('opens-beside')).toBe(true)
  })

  it('opens the account menu with settings and log out', async () => {
    await mount(AccountBar, { variant: 'sidebar' })
    expect(host.querySelector('.menu')).toBeNull()
    account().click()
    await nextTick()
    expect(account().getAttribute('aria-expanded')).toBe('true')
    const items = [...host.querySelectorAll('.menu-item')].map((el) => el.textContent.trim())
    expect(items).toEqual(['Settings', 'Log out'])
    expect(host.querySelector('.menu-email').textContent).toBe('demo@example.org')
  })

  it('follows the interface language', async () => {
    await mount(AccountBar, { variant: 'sidebar' })
    setLocale('tr')
    await nextTick()
    expect(account().getAttribute('aria-label')).toBe('Demo User, Hesap menüsü')
    expect(language().textContent.trim()).toBe('TR')
  })
})

describe('AppRailLayout', () => {
  it('puts the account bar in a rail beside the content it is given', async () => {
    await mount({
      components: { AppRailLayout },
      template: '<AppRailLayout><main class="probe" /></AppRailLayout>',
    })
    expect(host.querySelector('.rail .account-bar.is-rail')).not.toBeNull()
    expect(host.querySelector('.rail-content > .probe')).not.toBeNull()
  })
})
