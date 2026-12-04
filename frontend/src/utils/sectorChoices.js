import { computed, ref, watch } from 'vue'
import { getSectorCounts } from './reportsApi.js'

// A sector needs this many reports for the chosen country and period to be
// offered: with fewer, a report on it has too little to draw on.
export const MIN_SECTOR_REPORTS = 5

// The sectors worth offering. `counts` is { sector: reports } for the chosen
// country and period, or null while it is not known (then every sector stays).
export function sectorsWithEnough(themes, counts, min = MIN_SECTOR_REPORTS) {
  if (!counts) return themes
  return themes.filter((theme) => (counts[theme] || 0) >= min)
}

/**
 * The report form's sector list for its country and period. `themes` is every
 * sector (a ref), `scope` a getter of { country, date_from, date_to }.
 *
 * The counts are fetched again when the scope changes. Until they arrive for a
 * new country, and whenever they cannot be fetched, every sector is offered, so
 * the form never depends on this request.
 */
export function useSectorChoices(themes, scope) {
  const counts = ref(null)
  let latest = 0

  watch(
    () => {
      const { country, date_from, date_to } = scope()
      return [country, date_from, date_to]
    },
    async ([country, date_from, date_to], [previousCountry]) => {
      const mine = ++latest
      // Another country's counts say nothing about this one; a new period for the
      // same country keeps the list steady until its own counts arrive.
      if (country !== previousCountry) counts.value = null
      if (!country) return
      try {
        const res = await getSectorCounts({ country, date_from, date_to })
        if (mine === latest) counts.value = (res && res.counts) || null
      } catch {
        if (mine === latest) counts.value = null
      }
    },
  )

  const offered = computed(() => sectorsWithEnough(themes.value, counts.value))
  return { offered }
}
