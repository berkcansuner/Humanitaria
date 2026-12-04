import { computed, ref, watch } from 'vue'
import { getCountryCounts, getSectorCounts } from './reportsApi.js'

// A country or a sector needs this many reports in the chosen period to be
// offered: with fewer, a report on it has too little to draw on.
export const MIN_REPORTS = 5

// The names worth offering. `counts` is { name: reports }, or null while it is
// not known (then every name stays).
export function withEnoughReports(names, counts, min = MIN_REPORTS) {
  if (!counts) return names
  return names.filter((name) => (counts[name] || 0) >= min)
}

// Counts that follow a watched scope. `load(scope)` gives a promise of
// { counts }, or null when there is nothing to ask yet. While a new answer is on
// its way the last counts stay if `keep(scope, previous)` says they still fit;
// otherwise, and whenever the request fails, the counts are unknown.
function useCounts(scope, load, keep) {
  const counts = ref(null)
  let latest = 0
  watch(scope, async (now, before) => {
    const mine = ++latest
    if (!keep(now, before)) counts.value = null
    const request = load(now)
    if (!request) return
    try {
      const res = await request
      if (mine === latest) counts.value = (res && res.counts) || null
    } catch {
      if (mine === latest) counts.value = null
    }
  })
  return counts
}

/**
 * The report form's country list for its period. `countries` is every country
 * (a ref), `scope` a getter of { date_from, date_to }. A new period keeps the
 * list steady until its own counts arrive. Until the first counts arrive, and
 * whenever they cannot be fetched, every country is offered, so the form never
 * depends on this request.
 */
export function useCountryChoices(countries, scope) {
  const counts = useCounts(
    () => [scope().date_from, scope().date_to],
    ([date_from, date_to]) =>
      date_from || date_to ? getCountryCounts({ date_from, date_to }) : null,
    () => true,
  )
  const offered = computed(() => withEnoughReports(countries.value, counts.value))
  return { offered }
}

/**
 * The form's sector list for its country and period. `themes` is every sector (a
 * ref), `scope` a getter of { country, date_from, date_to }. Another country's
 * counts say nothing about this one, so a new country starts from every sector.
 */
export function useSectorChoices(themes, scope) {
  const counts = useCounts(
    () => [scope().country, scope().date_from, scope().date_to],
    ([country, date_from, date_to]) =>
      country ? getSectorCounts({ country, date_from, date_to }) : null,
    ([country], [previousCountry]) => country === previousCountry,
  )
  const offered = computed(() => withEnoughReports(themes.value, counts.value))
  return { offered }
}
