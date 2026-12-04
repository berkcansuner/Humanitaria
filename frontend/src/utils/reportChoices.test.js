import { describe, it, expect, beforeEach, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'
import {
  MIN_REPORTS,
  withEnoughReports,
  useCountryChoices,
  useSectorChoices,
} from './reportChoices.js'
import { getCountryCounts, getSectorCounts } from './reportsApi.js'

vi.mock('./reportsApi.js', () => ({ getCountryCounts: vi.fn(), getSectorCounts: vi.fn() }))

const THEMES = ['Education', 'Health', 'Mine Action']
const settle = async () => {
  await new Promise((r) => setTimeout(r))
  await nextTick()
}

describe('withEnoughReports', () => {
  it('keeps the sectors with at least five reports, in the list order', () => {
    expect(MIN_REPORTS).toBe(5)
    expect(withEnoughReports(THEMES, { Health: 89, Education: 5, 'Mine Action': 4 })).toEqual([
      'Education',
      'Health',
    ])
  })

  it('leaves out a sector with no reports at all', () => {
    expect(withEnoughReports(THEMES, { Health: 12 })).toEqual(['Health'])
    expect(withEnoughReports(THEMES, {})).toEqual([])
  })

  it('keeps every sector while the counts are not known', () => {
    expect(withEnoughReports(THEMES, null)).toEqual(THEMES)
  })
})

describe('useSectorChoices', () => {
  let scope
  beforeEach(() => {
    vi.mocked(getSectorCounts).mockReset()
    scope = reactive({ country: '', date_from: '2026-09-04', date_to: '2026-12-04' })
  })

  it('offers every sector and asks nothing before a country is chosen', async () => {
    const { offered } = useSectorChoices(ref(THEMES), () => scope)
    await settle()
    expect(offered.value).toEqual(THEMES)
    expect(getSectorCounts).not.toHaveBeenCalled()
  })

  it('counts for the chosen country and period, and again when either changes', async () => {
    vi.mocked(getSectorCounts).mockResolvedValue({ counts: { Health: 89, Education: 2 } })
    const { offered } = useSectorChoices(ref(THEMES), () => scope)
    scope.country = 'Sudan'
    await settle()
    expect(getSectorCounts).toHaveBeenLastCalledWith({
      country: 'Sudan',
      date_from: '2026-09-04',
      date_to: '2026-12-04',
    })
    expect(offered.value).toEqual(['Health'])

    vi.mocked(getSectorCounts).mockResolvedValue({ counts: { Health: 288, Education: 112 } })
    scope.date_from = '2025-12-04'
    await settle()
    expect(getSectorCounts).toHaveBeenCalledTimes(2)
    expect(offered.value).toEqual(['Education', 'Health'])
  })

  it('offers every sector when the counts cannot be had', async () => {
    vi.mocked(getSectorCounts).mockResolvedValue({ counts: null })
    const { offered } = useSectorChoices(ref(THEMES), () => scope)
    scope.country = 'Sudan'
    await settle()
    expect(offered.value).toEqual(THEMES)

    vi.mocked(getSectorCounts).mockRejectedValue(new Error('offline'))
    scope.country = 'Yemen'
    await settle()
    expect(offered.value).toEqual(THEMES)
  })

  it("does not show one country's sectors for the next while its counts load", async () => {
    vi.mocked(getSectorCounts).mockResolvedValue({ counts: { Health: 89 } })
    const { offered } = useSectorChoices(ref(THEMES), () => scope)
    scope.country = 'Sudan'
    await settle()
    expect(offered.value).toEqual(['Health'])

    let answer
    vi.mocked(getSectorCounts).mockReturnValue(new Promise((r) => (answer = r)))
    scope.country = 'Yemen'
    await settle()
    expect(offered.value).toEqual(THEMES)
    answer({ counts: { Education: 9 } })
    await settle()
    expect(offered.value).toEqual(['Education'])
  })

  it('ignores an answer that arrives after a newer request', async () => {
    const answers = []
    vi.mocked(getSectorCounts).mockImplementation(() => new Promise((r) => answers.push(r)))
    const { offered } = useSectorChoices(ref(THEMES), () => scope)
    scope.country = 'Sudan'
    await settle()
    scope.country = 'Yemen'
    await settle()
    answers[1]({ counts: { Education: 9 } })
    await settle()
    answers[0]({ counts: { Health: 89 } })
    await settle()
    expect(offered.value).toEqual(['Education'])
  })
})

describe('useCountryChoices', () => {
  const COUNTRIES = ['Cyprus', 'Sudan', 'Yemen']
  let scope
  beforeEach(() => {
    vi.mocked(getCountryCounts).mockReset()
    scope = reactive({ date_from: '', date_to: '' })
  })

  it('offers every country and asks nothing before the period is set', async () => {
    const { offered } = useCountryChoices(ref(COUNTRIES), () => scope)
    await settle()
    expect(offered.value).toEqual(COUNTRIES)
    expect(getCountryCounts).not.toHaveBeenCalled()
  })

  it('leaves out the countries with too few reports in the period', async () => {
    vi.mocked(getCountryCounts).mockResolvedValue({ counts: { Cyprus: 2, Sudan: 244, Yemen: 5 } })
    const { offered } = useCountryChoices(ref(COUNTRIES), () => scope)
    Object.assign(scope, { date_from: '2026-09-04', date_to: '2026-12-04' })
    await settle()
    expect(getCountryCounts).toHaveBeenLastCalledWith({
      date_from: '2026-09-04',
      date_to: '2026-12-04',
    })
    expect(offered.value).toEqual(['Sudan', 'Yemen'])
  })

  it('keeps the list steady while a new period is counted, then follows it', async () => {
    vi.mocked(getCountryCounts).mockResolvedValue({ counts: { Cyprus: 2, Sudan: 244 } })
    const { offered } = useCountryChoices(ref(COUNTRIES), () => scope)
    Object.assign(scope, { date_from: '2026-09-04', date_to: '2026-12-04' })
    await settle()
    expect(offered.value).toEqual(['Sudan'])

    let answer
    vi.mocked(getCountryCounts).mockReturnValue(new Promise((r) => (answer = r)))
    scope.date_from = '2025-12-04'
    await settle()
    expect(offered.value).toEqual(['Sudan'])
    answer({ counts: { Cyprus: 11, Sudan: 750 } })
    await settle()
    expect(offered.value).toEqual(['Cyprus', 'Sudan'])
  })

  it('offers every country when the counts cannot be had', async () => {
    vi.mocked(getCountryCounts).mockResolvedValue({ counts: null })
    const { offered } = useCountryChoices(ref(COUNTRIES), () => scope)
    scope.date_to = '2026-12-04'
    await settle()
    expect(offered.value).toEqual(COUNTRIES)

    vi.mocked(getCountryCounts).mockRejectedValue(new Error('offline'))
    scope.date_to = '2026-12-03'
    await settle()
    expect(offered.value).toEqual(COUNTRIES)
  })
})
