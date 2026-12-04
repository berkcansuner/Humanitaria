/**
 * M&E report endpoints. Reuses the shared request() wrapper (credentials + JSON
 * + 401 → session-expired). Streaming generation is done with a raw fetch in the
 * view (like the chat composer), so it is not wrapped here.
 */
import { request } from './api.js'

export function getReportOptions() {
  return request('/reports/options', { method: 'GET' })
}

// Reports per sector for a country and period: { counts: { sector: n } }, or
// { counts: null } when the server cannot count them.
export function getSectorCounts({ country, date_from, date_to }) {
  const params = new URLSearchParams({ country })
  if (date_from) params.set('date_from', date_from)
  if (date_to) params.set('date_to', date_to)
  return request(`/reports/sector-counts?${params}`, { method: 'GET' })
}

// Reports per country in a period: { counts: { country: n } }, or
// { counts: null } when the server cannot count them.
export function getCountryCounts({ date_from, date_to }) {
  const params = new URLSearchParams()
  if (date_from) params.set('date_from', date_from)
  if (date_to) params.set('date_to', date_to)
  return request(`/reports/country-counts?${params}`, { method: 'GET' })
}

export function listReports() {
  return request('/reports/list', { method: 'GET' })
}

export function getReport(id) {
  return request(`/reports/${id}`, { method: 'GET' })
}

export function deleteReport(id) {
  return request(`/reports/${id}`, { method: 'DELETE' })
}
