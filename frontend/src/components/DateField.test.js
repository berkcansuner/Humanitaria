import { describe, it, expect, afterEach } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'
import { i18n } from '../i18n/index.js'
import { setLocale } from '../i18n/locale.js'
import DateField from './DateField.vue'

let app
let host
const value = ref('')

function mount(props = {}) {
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () =>
      h(DateField, {
        modelValue: value.value,
        'onUpdate:modelValue': (v) => (value.value = v),
        ...props,
      }),
  })
  app.use(i18n).mount(host)
}
const textInput = () => host.querySelector('.date-text')
async function type(text) {
  textInput().value = text
  textInput().dispatchEvent(new Event('input'))
  textInput().dispatchEvent(new Event('blur'))
  await nextTick()
}

afterEach(() => {
  app.unmount()
  host.remove()
  setLocale('en')
})

describe('DateField', () => {
  it('shows its day as day.month.year whatever the browser locale', () => {
    value.value = '2026-08-25'
    mount()
    expect(textInput().value).toBe('25.08.2026')
    expect(textInput().placeholder).toBe('dd.mm.yyyy')
  })

  it('takes a typed day and gives it back as YYYY-MM-DD', async () => {
    value.value = '2026-08-25'
    mount()
    await type('1.9.2026')
    expect(value.value).toBe('2026-09-01')
    expect(textInput().value).toBe('01.09.2026')
  })

  it('moves a day outside its bounds to the nearest bound', async () => {
    value.value = '2026-08-25'
    mount({ min: '2026-01-01', max: '2026-11-26' })
    await type('01.12.2026')
    expect(value.value).toBe('2026-11-26')
    await type('01.01.2020')
    expect(value.value).toBe('2026-01-01')
  })

  it('keeps the last good day and marks text that is not a day', async () => {
    value.value = '2026-08-25'
    mount()
    await type('31.02.2026')
    expect(value.value).toBe('2026-08-25')
    expect(textInput().getAttribute('aria-invalid')).toBe('true')
    await type('')
    expect(textInput().value).toBe('25.08.2026')
    expect(textInput().getAttribute('aria-invalid')).toBeNull()
  })

  describe('the calendar', () => {
    const pick = () => host.querySelector('.date-pick')
    const calendar = () => host.querySelector('.cal')
    const day = (iso) => host.querySelector(`.cal-day[data-day="${iso}"]`)
    const title = () => host.querySelector('.cal-title').textContent
    const [prev, next] = [0, 1].map((i) => () => host.querySelectorAll('.cal-nav')[i])
    async function open() {
      pick().click()
      await nextTick()
      await nextTick()
    }
    async function press(key, options = {}) {
      document.activeElement.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }),
      )
      await nextTick()
      await nextTick()
    }

    it('opens on the month of the chosen day, with the keyboard on that day', async () => {
      value.value = '2026-08-25'
      mount()
      expect(calendar()).toBeNull()
      expect(pick().getAttribute('aria-expanded')).toBe('false')
      await open()
      expect(pick().getAttribute('aria-expanded')).toBe('true')
      expect(calendar().getAttribute('role')).toBe('dialog')
      expect(title()).toBe('August 2026')
      expect(day('2026-08-25').getAttribute('aria-pressed')).toBe('true')
      expect(document.activeElement).toBe(day('2026-08-25'))
      expect(host.querySelectorAll('.cal-day')).toHaveLength(31)
      // Monday first, and every day says its whole date to a screen reader.
      expect([...host.querySelectorAll('.cal-grid th')].map((th) => th.textContent)).toEqual([
        'Mon',
        'Tue',
        'Wed',
        'Thu',
        'Fri',
        'Sat',
        'Sun',
      ])
      expect(day('2026-08-25').getAttribute('aria-label')).toMatch(/^Tuesday,? 25 August 2026$/)
    })

    it('takes a clicked day, closes and hands focus back to its button', async () => {
      value.value = '2026-08-25'
      mount()
      await open()
      day('2026-08-03').click()
      await nextTick()
      await nextTick()
      expect(value.value).toBe('2026-08-03')
      expect(textInput().value).toBe('03.08.2026')
      expect(calendar()).toBeNull()
      expect(document.activeElement).toBe(pick())
    })

    it('moves by day, week and month from the keyboard and chooses with Enter', async () => {
      value.value = '2026-08-25'
      mount()
      await open()
      await press('ArrowRight')
      expect(document.activeElement).toBe(day('2026-08-26'))
      await press('ArrowDown')
      expect(document.activeElement).toBe(day('2026-09-02'))
      expect(title()).toBe('September 2026')
      await press('Home')
      expect(document.activeElement).toBe(day('2026-08-31'))
      await press('End')
      expect(document.activeElement).toBe(day('2026-09-06'))
      await press('PageUp')
      expect(document.activeElement).toBe(day('2026-08-06'))
      await press('ArrowUp')
      expect(document.activeElement).toBe(day('2026-07-30'))
      document.activeElement.click() // Enter and Space click a focused button
      await nextTick()
      expect(value.value).toBe('2026-07-30')
    })

    it('closes on Escape without changing the day', async () => {
      value.value = '2026-08-25'
      mount()
      await open()
      await press('ArrowRight')
      await press('Escape')
      expect(calendar()).toBeNull()
      expect(value.value).toBe('2026-08-25')
      expect(document.activeElement).toBe(pick())
    })

    it('keeps Tab inside: the two arrows, then the day the keyboard is on', async () => {
      value.value = '2026-08-25'
      mount()
      await open()
      await press('Tab')
      expect(document.activeElement).toBe(prev())
      await press('Tab')
      expect(document.activeElement).toBe(next())
      await press('Tab')
      expect(document.activeElement).toBe(day('2026-08-25'))
      await press('Tab', { shiftKey: true })
      expect(document.activeElement).toBe(next())
    })

    it('stays inside its bounds: days past them are off, and so are the months', async () => {
      value.value = '2026-11-20'
      mount({ min: '2026-10-28', max: '2026-11-26' })
      await open()
      expect(day('2026-11-26').disabled).toBe(false)
      expect(day('2026-11-27').disabled).toBe(true)
      expect(next().disabled).toBe(true)
      expect(prev().disabled).toBe(false)
      await press('PageDown')
      expect(document.activeElement).toBe(day('2026-11-26'))
      prev().focus()
      prev().click()
      await nextTick()
      await nextTick()
      expect(title()).toBe('October 2026')
      expect(day('2026-10-27').disabled).toBe(true)
      // The step turned its own arrow off, so the keyboard lands on a day.
      expect(prev().disabled).toBe(true)
      expect(document.activeElement).toBe(day('2026-10-28'))
    })

    it('opens on the latest day allowed when today is past it and no day is set', async () => {
      value.value = ''
      mount({ min: '2020-01-01', max: '2020-03-15' })
      await open()
      expect(title()).toBe('March 2020')
      expect(document.activeElement).toBe(day('2020-03-15'))
    })

    it('closes on a press outside, and on a second press of its button', async () => {
      value.value = '2026-08-25'
      mount()
      await open()
      calendar().dispatchEvent(new Event('pointerdown', { bubbles: true }))
      await nextTick()
      expect(calendar()).not.toBeNull()
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      await nextTick()
      expect(calendar()).toBeNull()
      await open()
      pick().click()
      await nextTick()
      expect(calendar()).toBeNull()
    })

    it('names the month, the weekdays and the days in Turkish', async () => {
      value.value = '2026-08-25'
      setLocale('tr')
      mount()
      await open()
      expect(title()).toBe('Ağustos 2026')
      expect(host.querySelector('.cal-grid th').textContent).toBe('Pzt')
      expect(day('2026-08-25').getAttribute('aria-label')).toBe('25 Ağustos 2026 Salı')
      expect(prev().getAttribute('aria-label')).toBe('Önceki ay')
      expect(next().getAttribute('aria-label')).toBe('Sonraki ay')
    })
  })

  it('names its placeholder and calendar button in the interface language', async () => {
    setLocale('tr')
    mount()
    await nextTick()
    expect(textInput().placeholder).toBe('gg.aa.yyyy')
    expect(host.querySelector('.date-pick').getAttribute('aria-label')).toBe('Takvimden tarih seç')
  })
})
