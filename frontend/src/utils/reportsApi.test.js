import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  getReportOptions,
  getCountryCounts,
  getSectorCounts,
  listReports,
  getReport,
  deleteReport,
} from './reportsApi.js'

vi.mock('./authStore.js', () => ({ handleSessionExpired: vi.fn() }))

describe('reports api client', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('getReportOptions GETs /reports/options', async () => {
    const data = { countries: ['Sudan'], themes: ['Health'] }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(data) }),
    )
    const result = await getReportOptions()
    expect(fetch).toHaveBeenCalledWith(
      '/reports/options',
      expect.objectContaining({ method: 'GET' }),
    )
    expect(result).toEqual(data)
  })

  it('listReports GETs /reports', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ reports: [] }) }),
    )
    await listReports()
    expect(fetch).toHaveBeenCalledWith('/reports/list', expect.objectContaining({ method: 'GET' }))
  })

  it('getReport GETs the report path', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ id: 'r1' }) }),
    )
    await getReport('r1')
    expect(fetch).toHaveBeenCalledWith('/reports/r1', expect.objectContaining({ method: 'GET' }))
  })

  it('deleteReport DELETEs the report path', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ ok: true }) }),
    )
    await deleteReport('r1')
    expect(fetch).toHaveBeenCalledWith('/reports/r1', expect.objectContaining({ method: 'DELETE' }))
  })

  it('getSectorCounts asks for a country and its period, leaving out an empty date', async () => {
    const data = { counts: { Health: 12 } }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(data) }),
    )
    const result = await getSectorCounts({
      country: 'Côte d’Ivoire',
      date_from: '2026-09-04',
      date_to: '',
    })
    expect(fetch).toHaveBeenCalledWith(
      '/reports/sector-counts?country=C%C3%B4te+d%E2%80%99Ivoire&date_from=2026-09-04',
      expect.objectContaining({ method: 'GET' }),
    )
    expect(result).toEqual(data)
  })

  it('getCountryCounts asks for a period', async () => {
    const data = { counts: { Sudan: 244 } }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(data) }),
    )
    const result = await getCountryCounts({ date_from: '2026-09-04', date_to: '2026-12-04' })
    expect(fetch).toHaveBeenCalledWith(
      '/reports/country-counts?date_from=2026-09-04&date_to=2026-12-04',
      expect.objectContaining({ method: 'GET' }),
    )
    expect(result).toEqual(data)
  })

  it('on 401 triggers session-expiry handling', async () => {
    const { handleSessionExpired } = await import('./authStore.js')
    handleSessionExpired.mockClear()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }))
    await expect(listReports()).rejects.toMatchObject({ status: 401 })
    expect(handleSessionExpired).toHaveBeenCalledTimes(1)
  })
})
