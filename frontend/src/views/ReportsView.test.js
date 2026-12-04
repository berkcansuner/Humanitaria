import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { i18n } from '../i18n/index.js'
import { setLocale } from '../i18n/locale.js'
import { router } from '../router/index.js'
import App from '../App.vue'
import {
  getReportOptions,
  getCountryCounts,
  getSectorCounts,
  listReports,
  getReport,
} from '../utils/reportsApi.js'
import en from '../locales/en.json'
import tr from '../locales/tr.json'

vi.mock('../utils/reportsApi.js', () => ({
  getReportOptions: vi.fn(),
  getCountryCounts: vi.fn(async () => ({ counts: null })),
  getSectorCounts: vi.fn(async () => ({ counts: null })),
  listReports: vi.fn(),
  getReport: vi.fn(),
  deleteReport: vi.fn(),
}))
vi.mock('../utils/authStore.js', () => ({
  auth: { user: { name: 'Demo User', email: 'demo@example.org' }, ready: true },
  refresh: vi.fn(),
  isAuthenticated: () => true,
  isAdmin: () => false,
  doLogout: vi.fn(),
  handleSessionExpired: vi.fn(),
}))

const SAVED = {
  id: 'r1',
  report_type: 'situation',
  country: 'Sudan',
  theme: 'Health',
  date_from: '2026-08-01',
  date_to: '2026-10-31',
  language: 'en',
  title: 'Sudan · Health · 2026-08-01 – 2026-10-31',
  previous_report_id: null,
  created_at: '2026-11-01T09:00:00',
}

// jsdom has no scrolling; the router's scrollBehavior calls it on every navigation.
const realScrollTo = window.scrollTo
beforeAll(() => {
  window.scrollTo = () => {}
})
afterAll(() => {
  window.scrollTo = realScrollTo
})

let app
let host

// The real router: it re-applies the route's tab title on every language change.
async function mount(path = '/reports') {
  await router.push(path)
  await router.isReady()
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({ template: '<router-view />' })
  app.use(router).use(i18n)
  app.mount(host)
  await flush()
}

const flush = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r))
    await nextTick()
  }
}
const text = (sel) => host.querySelector(sel)?.textContent.trim()
// The report type is a radio group; country, sector and language are selects.
const chooseType = async (value) => {
  host.querySelector(`.type-radio[value="${value}"]`).click()
  await flush()
}

describe('ReportsView in two languages', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('en')
    vi.mocked(getReportOptions).mockResolvedValue({ countries: ['Sudan'], themes: ['Health'] })
    vi.mocked(listReports).mockResolvedValue({ reports: [] })
    vi.mocked(getReport).mockReset()
  })
  afterEach(async () => {
    app.unmount()
    host.remove()
    vi.unstubAllGlobals()
    localStorage.clear()
    setLocale('en')
    await router.push('/')
  })

  it('opens the report form in the interface language', async () => {
    setLocale('tr')
    await mount()
    expect(host.querySelector('.report-form select:last-of-type')).toBeTruthy()
    const language = [...host.querySelectorAll('.report-form select')].at(-1)
    expect(language.value).toBe('tr')
    expect(text('.form-title')).toBe(tr.reports.form.title)
  })

  it('opens the form behind "New report" in the language chosen since the page loaded', async () => {
    vi.mocked(listReports).mockResolvedValue({ reports: [SAVED] })
    await mount()
    setLocale('tr')
    await flush()
    host.querySelector('.new-report-btn').click()
    await flush()
    const language = [...host.querySelectorAll('.report-form select')].at(-1)
    expect(language.value).toBe('tr')
    // Report types and sectors are named in the interface language.
    const types = [...host.querySelectorAll('.type-name')].map((o) => o.textContent.trim())
    expect(types).toEqual(Object.values(tr.reports.types))
    const descriptions = [...host.querySelectorAll('.type-desc')].map((o) => o.textContent.trim())
    expect(descriptions).toEqual(Object.values(tr.reports.typeDescriptions))
    const sectors = [...host.querySelectorAll('.report-form select')[1].options].map((o) => o.text)
    expect(sectors).toEqual([tr.reports.form.allSectors, tr.reports.sectors.health])
  })

  describe('the sector list', () => {
    const selects = () => [...host.querySelectorAll('.report-form select')]
    const sectors = () => [...selects()[1].options].map((o) => o.value)
    const choose = async (select, value) => {
      select.value = value
      select.dispatchEvent(new Event('change'))
      await flush()
    }

    beforeEach(() => {
      vi.mocked(getReportOptions).mockResolvedValue({
        countries: ['Sudan', 'Türkiye'],
        themes: ['Education', 'Health', 'Mine Action'],
      })
      vi.mocked(getSectorCounts).mockImplementation(async ({ country }) => ({
        counts:
          country === 'Sudan' ? { Education: 44, Health: 89, 'Mine Action': 2 } : { Health: 3 },
      }))
    })

    it('holds every sector until a country is chosen, and says how it is narrowed', async () => {
      await mount()
      expect(sectors()).toEqual(['', 'Education', 'Health', 'Mine Action'])
      expect(getSectorCounts).not.toHaveBeenCalled()
      expect(text('#scope-hint')).toBe(
        'Only countries and sectors with at least 5 reports in the period are listed.',
      )
      expect(selects()[0].getAttribute('aria-describedby')).toBe('scope-hint')
      expect(selects()[1].getAttribute('aria-describedby')).toBe('scope-hint')
    })

    it('leaves out the sectors with too few reports for the country and period', async () => {
      await mount()
      await choose(selects()[0], 'Sudan')
      const asked = vi.mocked(getSectorCounts).mock.calls.at(-1)[0]
      expect(asked.country).toBe('Sudan')
      expect(asked.date_from).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(asked.date_to).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(sectors()).toEqual(['', 'Education', 'Health'])
    })

    it('goes back to all sectors when the chosen one is not offered for a new country', async () => {
      await mount()
      await choose(selects()[0], 'Sudan')
      await choose(selects()[1], 'Health')
      expect(selects()[1].value).toBe('Health')
      await choose(selects()[0], 'Türkiye')
      expect(sectors()).toEqual([''])
      expect(selects()[1].value).toBe('')
    })

    it('lists every sector when the counts cannot be had', async () => {
      vi.mocked(getSectorCounts).mockResolvedValue({ counts: null })
      await mount()
      await choose(selects()[0], 'Sudan')
      expect(sectors()).toEqual(['', 'Education', 'Health', 'Mine Action'])
    })
  })

  describe('the country list', () => {
    const selects = () => [...host.querySelectorAll('.report-form select')]
    const countries = () => [...selects()[0].options].map((o) => o.value)
    const choose = async (select, value) => {
      select.value = value
      select.dispatchEvent(new Event('change'))
      await flush()
    }
    const typeFrom = async (day) => {
      const from = host.querySelector('.report-form .date-text')
      from.value = day
      from.dispatchEvent(new Event('input'))
      from.dispatchEvent(new Event('blur'))
      await flush()
    }

    beforeEach(() => {
      vi.mocked(getReportOptions).mockResolvedValue({
        countries: ['Cyprus', 'Sudan', 'Yemen'],
        themes: ['Health'],
      })
    })
    afterEach(() => {
      vi.mocked(getCountryCounts).mockImplementation(async () => ({ counts: null }))
    })

    it('leaves out the countries with too few reports in the period', async () => {
      vi.mocked(getCountryCounts).mockResolvedValue({
        counts: { Cyprus: 2, Sudan: 244, Yemen: 5 },
      })
      await mount()
      const asked = vi.mocked(getCountryCounts).mock.calls.at(-1)[0]
      expect(asked.date_from).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(asked.date_to).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(countries()).toEqual(['', 'Sudan', 'Yemen'])
    })

    it('lists every country when the counts cannot be had', async () => {
      await mount()
      expect(countries()).toEqual(['', 'Cyprus', 'Sudan', 'Yemen'])
    })

    it('lets go of the chosen country when a new period no longer offers it', async () => {
      vi.mocked(getCountryCounts).mockResolvedValue({ counts: { Cyprus: 11, Sudan: 750 } })
      await mount()
      await choose(selects()[0], 'Cyprus')
      expect(selects()[0].value).toBe('Cyprus')

      vi.mocked(getCountryCounts).mockResolvedValue({ counts: { Cyprus: 2, Sudan: 244 } })
      const to = host.querySelectorAll('.report-form .date-text')[1].value
      const [d, m, y] = to.split('.').map(Number)
      const earlier = new Date(y, m - 1, d - 30)
      const pad = (n) => String(n).padStart(2, '0')
      await typeFrom(
        `${pad(earlier.getDate())}.${pad(earlier.getMonth() + 1)}.${earlier.getFullYear()}`,
      )
      expect(countries()).toEqual(['', 'Sudan'])
      expect(selects()[0].value).toBe('')
      expect(host.querySelector('.generate-btn').disabled).toBe(true)
    })
  })

  it('"New report" closes the open report and puts the form in its place', async () => {
    vi.mocked(listReports).mockResolvedValue({ reports: [SAVED] })
    vi.mocked(getReport).mockResolvedValue({ ...SAVED, content: '## Summary\n\nText.' })
    await mount('/reports?report=r1')
    expect(host.querySelector('.report-form')).toBeNull()
    host.querySelector('.new-report-btn').click()
    await flush()
    expect(host.querySelector('.report-content')).toBeNull()
    expect(host.querySelector('.report-main .report-form')).toBeTruthy()
    expect(router.currentRoute.value.query.report).toBeUndefined()
    expect(document.activeElement.classList.contains('form-title')).toBe(true)
  })

  // Design scan 2026-12-04: "Humanitaria" (h1) was followed by "Saved reports" as an
  // h3. A screen reader's heading list must not skip a level.
  it('never skips a heading level, with a report open or the form', async () => {
    const skips = () => {
      const levels = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((h) =>
        Number(h.tagName[1]),
      )
      return levels.filter((l, i) => i > 0 && l > levels[i - 1] + 1)
    }
    vi.mocked(listReports).mockResolvedValue({ reports: [SAVED] })
    vi.mocked(getReport).mockResolvedValue({ ...SAVED, content: '## Summary\n\nText.' })
    await mount('/reports?report=r1')
    expect(host.querySelector('.saved-title-h').tagName).toBe('H2')
    expect(skips()).toEqual([])
    host.querySelector('.new-report-btn').click()
    await flush()
    expect(skips()).toEqual([])
  })

  it('offers copy and PDF on an open report, and no series actions', async () => {
    vi.mocked(listReports).mockResolvedValue({ reports: [SAVED] })
    vi.mocked(getReport).mockResolvedValue({ ...SAVED, content: '## Summary\n\nText.' })
    await mount('/reports?report=r1')
    const actions = [...host.querySelectorAll('.report-actions button')].map((b) =>
      b.textContent.trim(),
    )
    expect(actions).toEqual([en.reports.viewer.copy, en.reports.viewer.pdf])
  })

  // User feedback 2026-12-04: selecting the report's text to copy it took the two
  // buttons along. They sit in a bar above the report, outside its header and text.
  it('keeps the report actions outside the report itself', async () => {
    vi.mocked(listReports).mockResolvedValue({ reports: [SAVED] })
    vi.mocked(getReport).mockResolvedValue({ ...SAVED, content: '## Summary\n\nText.' })
    await mount('/reports?report=r1')
    const bar = host.querySelector('.report-actions')
    const head = host.querySelector('.report-head')
    expect(head.contains(bar)).toBe(false)
    expect(host.querySelector('.report-content').contains(bar)).toBe(false)
    // The bar comes before the report, so a selection from the title to the last
    // source never crosses it.
    expect(bar.compareDocumentPosition(head) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(head.textContent).not.toContain(en.reports.viewer.copy)
  })

  it("keeps the open report's tab title through a language switch", async () => {
    vi.mocked(listReports).mockResolvedValue({ reports: [SAVED] })
    vi.mocked(getReport).mockResolvedValue({ ...SAVED, content: '## Summary\n\nText.' })
    await mount('/reports?report=r1')
    expect(document.title).toBe('Sudan · Situation Report · Humanitaria')
    setLocale('tr')
    await flush()
    expect(document.title).toBe('Sudan · Durum raporu · Humanitaria')
  })

  it('names type and sector in the interface language, the report body in its own', async () => {
    vi.mocked(listReports).mockResolvedValue({ reports: [SAVED] })
    vi.mocked(getReport).mockResolvedValue({ ...SAVED, content: '## Summary\n\nText.' })
    setLocale('tr')
    await mount('/reports?report=r1')
    const meta = [...host.querySelectorAll('.report-meta .meta-part')].map((m) => m.textContent)
    expect(meta).toEqual(['Durum raporu', 'Sağlık', '01.08.2026 - 31.10.2026'])
    expect(host.querySelector('.report-content').getAttribute('lang')).toBe('en')
    expect(text('.saved-name')).toBe('Sudan')
    expect(text('.saved-sector')).toBe('Sağlık')
  })

  it('names a saved row in full in its tooltip, in the interface language', async () => {
    const yemen = {
      ...SAVED,
      id: 'y1',
      report_type: 'needs_assessment',
      country: 'Yemen',
      theme: 'Shelter and Non-Food Items',
      date_from: '2026-07-01',
      date_to: '2026-09-30',
      title:
        'Needs Assessment Brief — Yemen · Shelter and Non-Food Items · 2026-07-01 – 2026-09-30',
    }
    vi.mocked(listReports).mockResolvedValue({ reports: [yemen] })
    await mount()
    const tooltip = () => host.querySelector('.saved-open').getAttribute('title')
    // English keeps the stored title exactly as before.
    expect(tooltip()).toBe(yemen.title)
    setLocale('tr')
    await flush()
    expect(tooltip()).toBe(
      'Yemen · Barınma ve gıda dışı malzemeler · 01.07.2026 - 30.09.2026 · Rapor dili: İngilizce',
    )
    setLocale('en')
    await flush()
    expect(tooltip()).toBe(yemen.title)
  })

  it('names a saved report from its fields when its title has no period', async () => {
    const sudan = {
      ...SAVED,
      id: 't0',
      report_type: 'indicator_monitoring',
      theme: null,
      date_from: '2025-11-19',
      date_to: '2026-11-19',
      title: 'Indicator Monitoring Report — Sudan · All sectors',
    }
    vi.mocked(listReports).mockResolvedValue({ reports: [sudan] })
    vi.mocked(getReport).mockResolvedValue({ ...sudan, content: '## Summary\n\nText.' })
    await mount('/reports?report=t0')
    expect(text('.saved-name')).toBe('Sudan')
    expect(text('.saved-period')).toBe('19.11.2025 - 19.11.2026')
    expect(text('.report-title-h')).toBe('Sudan')
    const meta = [...host.querySelectorAll('.report-meta .meta-part')].map((m) => m.textContent)
    expect(meta).toEqual(['Indicator Monitoring Report', '19.11.2025 - 19.11.2026'])
  })

  describe("the saved list shows each report's language", () => {
    const syria = {
      ...SAVED,
      report_type: 'needs_assessment',
      country: 'Syrian Arab Republic',
      theme: null,
      date_from: '2025-11-18',
      date_to: '2026-11-18',
      title:
        'Needs Assessment Brief — Syrian Arab Republic · All sectors · 2025-11-18 – 2026-11-18',
    }
    const twins = [
      { ...syria, id: 'syr-en', language: 'en' },
      { ...syria, id: 'syr-tr', language: 'tr' },
    ]
    // The list keeps the order it was given (newest first).
    const rowOf = (id) => host.querySelectorAll('.saved-item')[twins.findIndex((r) => r.id === id)]
    const code = (li) => li.querySelector('.saved-lang-code')?.textContent.trim()
    const spoken = (li) => li.querySelector('.saved-lang .sr-only')?.textContent.trim()

    it('tells two otherwise identical reports apart by their language code', async () => {
      vi.mocked(listReports).mockResolvedValue({ reports: twins })
      await mount()
      expect(code(rowOf('syr-en'))).toBe('EN')
      expect(code(rowOf('syr-tr'))).toBe('TR')
      // The code sits in the meta line, which never truncates, not in the name.
      expect(rowOf('syr-tr').querySelector('.saved-meta .saved-lang')).toBeTruthy()
      expect(rowOf('syr-tr').querySelector('.saved-name .saved-lang')).toBeNull()
    })

    it('names the language in the interface language and follows a switch', async () => {
      vi.mocked(listReports).mockResolvedValue({ reports: twins })
      await mount()
      expect(spoken(rowOf('syr-en'))).toBe('Report language: English')
      expect(spoken(rowOf('syr-tr'))).toBe('Report language: Turkish')
      expect(rowOf('syr-tr').querySelector('.saved-lang-code').getAttribute('aria-hidden')).toBe(
        'true',
      )
      setLocale('tr')
      await flush()
      expect(spoken(rowOf('syr-en'))).toBe('Rapor dili: İngilizce')
      expect(spoken(rowOf('syr-tr'))).toBe('Rapor dili: Türkçe')
      // The code itself is the same in every interface language.
      expect(code(rowOf('syr-tr'))).toBe('TR')
    })

    it('shows another language the same way, and nothing when the language is unknown', async () => {
      vi.mocked(listReports).mockResolvedValue({
        reports: [
          { ...syria, id: 'fr', language: 'fr' },
          { ...syria, id: 'none', country: 'Haiti', language: null },
          { ...syria, id: 'blank', country: 'Chad', language: '' },
          { ...syria, id: 'junk', country: 'Mali', language: 'not a code' },
        ],
      })
      await mount()
      const items = [...host.querySelectorAll('.saved-item')]
      expect(code(items[0])).toBe('FR')
      expect(spoken(items[0])).toBe('Report language: French')
      for (const li of items.slice(1)) expect(li.querySelector('.saved-lang')).toBeNull()
    })

    it('puts the language in the Turkish tooltip, and keeps the English one as stored', async () => {
      vi.mocked(listReports).mockResolvedValue({ reports: twins })
      await mount()
      const tip = (id) => rowOf(id).querySelector('.saved-open').getAttribute('title')
      expect(tip('syr-tr')).toBe(syria.title)
      setLocale('tr')
      await flush()
      expect(tip('syr-tr')).toBe('Suriye · 18.11.2025 - 18.11.2026 · Rapor dili: Türkçe')
    })
  })

  describe('country names', () => {
    const select = () => host.querySelector('.report-form select')
    const options = () => [...select().options].slice(1).map((o) => [o.value, o.text.trim()])

    beforeEach(() => {
      vi.mocked(getReportOptions).mockResolvedValue({
        countries: ['Chad', 'Cyprus', 'Sudan', 'Syrian Arab Republic'],
        themes: ['Health'],
      })
    })

    it('are in Turkish in the Turkish interface, in Turkish order, sent as indexed', async () => {
      setLocale('tr')
      await mount()
      expect(options()).toEqual([
        ['Chad', 'Çad'],
        ['Cyprus', 'Kıbrıs'],
        ['Sudan', 'Sudan'],
        ['Syrian Arab Republic', 'Suriye'],
      ])
      select().value = 'Syrian Arab Republic'
      select().dispatchEvent(new Event('change'))
      await flush()
      expect(vi.mocked(getSectorCounts).mock.calls.at(-1)[0].country).toBe('Syrian Arab Republic')
    })

    it('are as ReliefWeb writes them in English, and follow a language switch', async () => {
      await mount()
      expect(options().map(([, shown]) => shown)).toEqual([
        'Chad',
        'Cyprus',
        'Sudan',
        'Syrian Arab Republic',
      ])
      setLocale('tr')
      await flush()
      expect(options().map(([, shown]) => shown)).toEqual(['Çad', 'Kıbrıs', 'Sudan', 'Suriye'])
    })

    it('name a saved report and the open report in the interface language', async () => {
      const saved = { ...SAVED, country: 'Syrian Arab Republic' }
      vi.mocked(listReports).mockResolvedValue({ reports: [saved] })
      vi.mocked(getReport).mockResolvedValue({ ...saved, content: '## Summary\n\nText.' })
      setLocale('tr')
      await mount('/reports?report=r1')
      expect(text('.saved-name')).toBe('Suriye')
      expect(text('.report-title-h')).toBe('Suriye')
      setLocale('en')
      await flush()
      expect(text('.saved-name')).toBe('Syrian Arab Republic')
    })
  })

  describe('the saved list names each type', () => {
    const q2 = {
      ...SAVED,
      id: 'q2',
      date_from: '2026-05-01',
      date_to: '2026-07-31',
      title: 'Sudan · Health · 2026-05-01 – 2026-07-31',
    }
    const yemen = {
      ...SAVED,
      id: 'y1',
      report_type: 'indicator_monitoring',
      country: 'Yemen',
      theme: null,
      title: 'Indicator Monitoring Report — Yemen · All sectors · 2026-08-01 – 2026-10-31',
    }
    const somalia = {
      ...SAVED,
      id: 's1',
      report_type: 'needs_assessment',
      country: 'Somalia',
      theme: null,
      title: 'Needs Assessment Brief — Somalia · All sectors · 2026-08-01 – 2026-10-31',
    }
    // The meta line's first row (the type and language), without the screen-reader-only
    // language name; NBSPs read as spaces.
    const typeLine = (el) => {
      const row = el.querySelector('.saved-meta > span').cloneNode(true)
      row.querySelectorAll('.sr-only').forEach((s) => s.remove())
      return row.textContent.replace(/\s+/g, ' ').trim()
    }

    it('shows the full type in every row, in both languages', async () => {
      vi.mocked(listReports).mockResolvedValue({ reports: [SAVED, yemen, somalia] })
      await mount()
      const rows = [...host.querySelectorAll('.saved-list > .saved-item')]
      expect(rows.map(typeLine)).toEqual([
        'Situation Report · EN',
        'Indicator Monitoring Report · EN',
        'Needs Assessment · EN',
      ])
      setLocale('tr')
      await flush()
      expect(rows.map(typeLine)).toEqual([
        'Durum raporu · EN',
        'Gösterge izleme raporu · EN',
        'İhtiyaç değerlendirmesi · EN',
      ])
      // The delete button names the type in full too.
      expect(rows[1].querySelector('.saved-del').getAttribute('aria-label')).toBe(
        'Raporu sil: Yemen, Gösterge izleme raporu, 01.08.2026 - 31.10.2026',
      )
    })

    it('lists reports with the same settings one by one, newest first', async () => {
      vi.mocked(listReports).mockResolvedValue({ reports: [SAVED, q2] })
      await mount()
      const rows = [...host.querySelectorAll('.saved-list > .saved-item')]
      expect(rows.map((r) => r.querySelector('.saved-period').textContent.trim())).toEqual([
        '01.08.2026 - 31.10.2026',
        '01.05.2026 - 31.07.2026',
      ])
      expect(host.querySelector('.saved-series-head')).toBeNull()
    })

    it('never starts a line of the meta with a separator', async () => {
      vi.mocked(listReports).mockResolvedValue({ reports: [SAVED, q2, yemen] })
      await mount()
      // The period sits on its own line under the type: no leading "·".
      expect(text('.saved-period')).toBe('01.08.2026 - 31.10.2026')
      // A wrap may only fall after a separator, never just before one: each "·" is
      // glued to the word in front of it by a no-break space.
      for (const meta of host.querySelectorAll('.saved-meta')) {
        expect(meta.textContent).not.toMatch(/[ \n\t]·/)
      }
    })
  })

  it('opens the source a chip in an Indicator Table cell points to', async () => {
    const report = {
      ...SAVED,
      report_type: 'indicator_monitoring',
      content:
        '## Indicator Table\n\n| Indicator | Latest value | As of |\n| --- | --- | --- |\n| IDPs | 3.1 million [2] | 31 January 2026 |',
      sources: [1, 2].map((n) => ({
        index: n,
        title: `Source ${n}`,
        url: `https://reliefweb.int/report/${n}`,
        source: 'OCHA',
        date: '2026-01-31',
      })),
    }
    vi.mocked(listReports).mockResolvedValue({ reports: [report] })
    vi.mocked(getReport).mockResolvedValue(report)
    await mount('/reports?report=r1')
    Element.prototype.scrollIntoView = () => {}
    const chip = host.querySelector('.report-content td a.cite')
    expect(chip.textContent).toBe('2')
    chip.click()
    await flush()
    delete Element.prototype.scrollIntoView
    expect(host.querySelector('.source-item.active').getAttribute('data-srcid')).toBe('2')
  })

  describe('while a report is being prepared', () => {
    // A stream the test feeds by hand: push() delivers one SSE event.
    function stubStream() {
      const queue = []
      let wake = null
      const enc = new TextEncoder()
      const reader = {
        read: () =>
          new Promise((resolve) => {
            const next = () => (queue.length ? resolve(queue.shift()) : (wake = next))
            next()
          }),
      }
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({ ok: true, status: 200, body: { getReader: () => reader } }),
      )
      const deliver = (item) => {
        queue.push(item)
        if (wake) {
          const w = wake
          wake = null
          w()
        }
      }
      return {
        push: (event, data) =>
          deliver({
            done: false,
            value: enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          }),
      }
    }
    async function start({ type = 'situation', theme = 'Health' } = {}) {
      await chooseType(type)
      const [country, sector] = host.querySelectorAll('.report-form select')
      country.value = 'Sudan'
      country.dispatchEvent(new Event('change'))
      sector.value = theme
      sector.dispatchEvent(new Event('change'))
      await flush()
      host.querySelector('.report-form').dispatchEvent(new Event('submit'))
      await flush()
    }
    const seconds = async (s) => {
      vi.advanceTimersByTime(s * 1000)
      await flush()
    }
    // The request line glues each "·" to the part before it with a no-break space.
    const request = () => text('.progress-request')?.replace(/\s+/g, ' ')
    const stage = () => text('.report-progress [role="status"]')
    const outline = () =>
      [...host.querySelectorAll('.progress-outline li')].map((li) => li.textContent.trim())

    beforeEach(() => {
      // The elapsed counter runs on setInterval and Date; flush() keeps real setTimeout.
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('shows the request, the stage and the time waited, then hands over to the text', async () => {
      const stream = stubStream()
      vi.mocked(getReport).mockResolvedValue({ ...SAVED, content: '## Summary\n\nText.' })
      await mount()
      await start()
      expect(request()).toMatch(/^Situation Report · Sudan · Health · .+ · English$/)
      expect(stage()).toBe(en.reports.viewer.reading)
      expect(outline()).toEqual(['Executive Summary', 'Key Findings', 'Outlook'])
      expect(text('.progress-elapsed')).toBe('0:00 elapsed')
      // Focus stays on Stop; nothing in the waiting state takes it.
      expect(document.activeElement.classList.contains('stop-gen')).toBe(true)

      await seconds(45)
      expect(text('.progress-elapsed')).toBe('0:45 elapsed')
      // The live region names the stage, never the time.
      expect(stage()).toBe(en.reports.viewer.reading)
      await seconds(75)
      expect(stage()).toBe(en.reports.progress.slow)

      stream.push('token', { content: '## Executive Summary\n\nNeeds rose [12].' })
      await flush()
      // The outline gives way to the text; the request line above it stays put.
      expect(host.querySelector('.progress-outline')).toBeNull()
      expect(text('.report-content h2')).toBe('Executive Summary')
      expect(request()).toMatch(/^Situation Report · Sudan/)
      expect(stage()).toBe(en.reports.progress.writing)

      stream.push('saved', { report_id: 'r1', title: SAVED.title })
      await flush()
      expect(host.querySelector('.report-progress')).toBeNull()
      expect(text('.report-title-h')).toBe('Sudan')
    })

    it('follows a language switch mid-wait without losing the time waited', async () => {
      stubStream()
      await mount()
      await start()
      await seconds(30)
      setLocale('tr')
      await flush()
      expect(request()).toMatch(/^Durum raporu · Sudan · Sağlık · .+ · İngilizce$/)
      expect(stage()).toBe(tr.reports.viewer.reading)
      expect(outline()).toEqual(['Yönetici özeti', 'Temel bulgular', 'Beklentiler'])
      expect(text('.progress-elapsed')).toBe('Geçen süre: 0:30')
      await seconds(5)
      expect(text('.progress-elapsed')).toBe('Geçen süre: 0:35')
    })

    // What the server says it is reading, before the first word (the "status" event).
    const READING = {
      stage: 'reading',
      count: 14,
      sources: [
        { title: 'Sudan: Humanitarian Access Snapshot', source: 'OCHA', date: '2026-10-11' },
        { title: 'IPC Acute Food Insecurity Analysis', source: 'IPC', date: '2026-10-02' },
        { title: 'WFP Sudan Situation Report #42', source: 'WFP', date: null },
      ],
    }
    const rows = () =>
      [...host.querySelectorAll('.progress-read li')].map((li) => [
        li.querySelector('.read-title').textContent.trim(),
        li.querySelector('.read-meta').textContent.trim(),
      ])

    it('names the sources being read once the server lists them', async () => {
      const stream = stubStream()
      await mount()
      await start()
      // Before the event: the general stage, and no list.
      expect(stage()).toBe(en.reports.viewer.reading)
      expect(host.querySelector('.progress-read')).toBeNull()

      stream.push('status', READING)
      await flush()
      expect(stage()).toBe('Reading 14 sources. The first words usually appear within two minutes.')
      expect(text('.progress-read .read-caption')).toBe("Sources in this report's reading list")
      expect(rows()).toEqual([
        ['Sudan: Humanitarian Access Snapshot', 'OCHA · 11.10.2026'],
        ['IPC Acute Food Insecurity Analysis', 'IPC · 02.10.2026'],
        ['WFP Sudan Situation Report #42', 'WFP'],
      ])
      // All rows are in the page at once: the row-by-row reveal is CSS only, so
      // reduced motion shows the same static list.
      expect(host.querySelectorAll('.progress-read li')).toHaveLength(3)
      // No "and N more": the list is the whole reading list.
      expect(host.querySelector('.progress-read .read-more')).toBeNull()
      // The outline of the sections to come is still there below it.
      expect(outline()).toEqual(['Executive Summary', 'Key Findings', 'Outlook'])

      stream.push('token', { content: '## Executive Summary\n\nNeeds rose [12].' })
      await flush()
      expect(host.querySelector('.progress-read')).toBeNull()
      expect(stage()).toBe(en.reports.progress.writing)
    })

    // User feedback 2026-12-04: a report that read six sources listed five and said
    // "and 1 more"; sixteen two-line rows pushed the outline off the screen. Three
    // one-line rows, and every source the report reads passes through them.
    const LONG = {
      stage: 'reading',
      count: 16,
      sources: Array.from({ length: 16 }, (_, i) => ({
        title: `Report ${i + 1}`,
        source: 'OCHA',
        date: '2026-10-01',
      })),
    }
    const titles = () => rows().map((r) => r[0])

    const motion = (reduce) =>
      vi.stubGlobal('matchMedia', (query) => ({
        matches: reduce && query.includes('reduce'),
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }))
    const names = (...n) => n.map((i) => `Report ${i}`)

    it('shows three sources at a time and turns through every one of them', async () => {
      motion(false)
      const stream = stubStream()
      await mount()
      await start()
      stream.push('status', LONG)
      await flush()
      expect(titles()).toEqual(names(1, 2, 3))
      expect(host.querySelector('.progress-read .read-more')).toBeNull()
      const seen = new Set(titles())
      for (const expected of [names(4, 5, 6), names(7, 8, 9), names(10, 11, 12)]) {
        await seconds(4)
        expect(titles()).toEqual(expected)
        titles().forEach((x) => seen.add(x))
      }
      await seconds(8)
      // The list wraps round: the last source, then the first two again.
      expect(titles()).toEqual(names(16, 1, 2))
      names(13, 14, 15, 16).forEach((x) => seen.add(x))
      expect(seen.size).toBe(16)
      // The live region named the count once; the turning rows are not announced.
      expect(stage()).toBe('Reading 16 sources. The first words usually appear within two minutes.')
      expect(outline()).toEqual(['Executive Summary', 'Key Findings', 'Outlook'])
    })

    it('holds the rows still while the pointer is on the list', async () => {
      motion(false)
      const stream = stubStream()
      await mount()
      await start()
      stream.push('status', LONG)
      await flush()
      const list = host.querySelector('.progress-read .read-list')
      list.dispatchEvent(new MouseEvent('mouseenter'))
      await seconds(12)
      expect(titles()).toEqual(names(1, 2, 3))
      host.querySelector('.progress-read .read-list').dispatchEvent(new MouseEvent('mouseleave'))
      await seconds(4)
      expect(titles()).toEqual(names(4, 5, 6))
    })

    it('lists every source, still, under reduced motion', async () => {
      motion(true)
      const stream = stubStream()
      await mount()
      await start()
      stream.push('status', LONG)
      await flush()
      const all = LONG.sources.map((s) => s.title)
      expect(titles()).toEqual(all)
      await seconds(30)
      expect(titles()).toEqual(all)
    })

    it('keeps the sources through a language switch, titles untranslated', async () => {
      const stream = stubStream()
      await mount()
      await start()
      stream.push('status', READING)
      await flush()
      await seconds(20)
      setLocale('tr')
      await flush()
      expect(stage()).toBe(
        '14 kaynak okunuyor. İlk sözcükler genellikle iki dakika içinde görünür.',
      )
      expect(text('.progress-read .read-caption')).toBe('Bu raporun okuma listesindeki kaynaklar')
      expect(rows()[0]).toEqual(['Sudan: Humanitarian Access Snapshot', 'OCHA · 11.10.2026'])
      expect(text('.progress-elapsed')).toBe('Geçen süre: 0:20')
    })
  })

  it('shows a generation error in the current language and follows a switch', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({ detail: 'Report limit reached', code: 'report_limit' }),
      }),
    )
    await mount()
    const country = host.querySelectorAll('.report-form select')[0]
    country.value = 'Sudan'
    country.dispatchEvent(new Event('change'))
    await flush()
    host.querySelector('.report-form').dispatchEvent(new Event('submit'))
    await flush()
    expect(text('.error-text')).toBe(en.errors.report_limit)
    setLocale('tr')
    await flush()
    expect(text('.error-text')).toBe(tr.errors.report_limit)
  })

  it('translates a streamed error by its code', async () => {
    const chunks = [
      new TextEncoder().encode(
        'event: error\ndata: {"code": "model_busy", "message": "The model is busy"}\n\n',
      ),
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        body: {
          getReader: () => ({
            read: async () =>
              chunks.length ? { done: false, value: chunks.shift() } : { done: true },
          }),
        },
      }),
    )
    setLocale('tr')
    await mount()
    const country = host.querySelectorAll('.report-form select')[0]
    country.value = 'Sudan'
    country.dispatchEvent(new Event('change'))
    await flush()
    host.querySelector('.report-form').dispatchEvent(new Event('submit'))
    await flush()
    expect(text('.error-text')).toBe(tr.errors.model_busy)
    setLocale('en')
    await flush()
    expect(text('.error-text')).toBe(en.errors.model_busy)
  })
})

// App.vue keeps the reports screen alive while another screen is open, so a
// report being written, or the one open, is still there on the way back.
describe('ReportsView kept alive across screens', () => {
  let push
  beforeEach(() => {
    localStorage.clear()
    setLocale('en')
    vi.mocked(getReportOptions).mockResolvedValue({ countries: ['Sudan'], themes: ['Health'] })
    vi.mocked(listReports).mockResolvedValue({ reports: [] })
    vi.mocked(getReport).mockReset()
  })
  afterEach(async () => {
    app.unmount()
    host.remove()
    vi.unstubAllGlobals()
    await router.push('/')
  })

  async function mountApp(path) {
    await router.push(path)
    await router.isReady()
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp(App)
    app.use(router).use(i18n)
    app.mount(host)
    await flush()
  }

  // A report stream the test feeds one SSE event at a time.
  function stubStream() {
    const queue = []
    let wake = null
    push = (event, data) => {
      queue.push(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
      wake?.()
    }
    const end = () => {
      queue.push(null)
      wake?.()
    }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        body: {
          getReader: () => ({
            read: async () => {
              while (!queue.length) await new Promise((r) => (wake = r))
              const value = queue.shift()
              return value ? { done: false, value } : { done: true }
            },
          }),
        },
      }),
    )
    return end
  }

  it('keeps a report being written, and saves it without touching the other screen', async () => {
    const end = stubStream()
    await mountApp('/reports')
    const country = host.querySelectorAll('.report-form select')[0]
    country.value = 'Sudan'
    country.dispatchEvent(new Event('change'))
    await flush()
    host.querySelector('.report-form').dispatchEvent(new Event('submit'))
    await flush()
    push('token', { content: '## Summary\n\nDisplacement rose.' })
    await flush()

    await router.push('/privacy')
    await flush()
    vi.mocked(getReport).mockResolvedValue({ ...SAVED, id: 'r9', content: '## Summary\n\nSaved.' })
    vi.mocked(listReports).mockResolvedValue({ reports: [{ ...SAVED, id: 'r9' }] })
    push('saved', { report_id: 'r9', title: SAVED.title })
    end()
    await flush()
    expect(router.currentRoute.value.fullPath).toBe('/privacy')
    expect(document.title).not.toContain('Situation Report')

    await router.push('/reports')
    await flush()
    expect(router.currentRoute.value.query.report).toBe('r9')
    expect(text('.report-content')).toContain('Saved.')
  })

  it('reopens the report that was open', async () => {
    vi.mocked(listReports).mockResolvedValue({ reports: [SAVED] })
    vi.mocked(getReport).mockResolvedValue({ ...SAVED, content: '## Summary\n\nText.' })
    await mountApp('/reports?report=r1')
    await router.push('/privacy')
    await flush()
    await router.push('/reports')
    await flush()
    expect(router.currentRoute.value.query.report).toBe('r1')
    expect(text('.report-content')).toContain('Text.')
    expect(document.title).toBe('Sudan · Situation Report · Humanitaria')
  })

  it('opens the report a link names when coming back', async () => {
    vi.mocked(listReports).mockResolvedValue({ reports: [SAVED, { ...SAVED, id: 'r2' }] })
    vi.mocked(getReport).mockImplementation(async (id) => ({
      ...SAVED,
      id,
      content: `## Summary\n\nReport ${id}.`,
    }))
    await mountApp('/reports?report=r1')
    await router.push('/privacy')
    await flush()
    await router.push('/reports?report=r2')
    await flush()
    expect(text('.report-content')).toContain('Report r2.')
  })
})
