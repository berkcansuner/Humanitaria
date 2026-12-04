// The page numbers a pager shows: the first and last page always, the current
// page with a neighbour on each side, and 'gap' where pages are left out. Past
// seven pages the list is always seven slots long, so the row keeps its width.
export function pageWindow(page, count) {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1)
  if (page <= 4) return [1, 2, 3, 4, 5, 'gap', count]
  if (page >= count - 3) return [1, 'gap', count - 4, count - 3, count - 2, count - 1, count]
  return [1, 'gap', page - 1, page, page + 1, 'gap', count]
}

// A typed page number as a page of the list (pulled to the nearest end), or null
// when the text is not a whole number.
export function clampPage(text, count) {
  const s = String(text).trim()
  if (!/^\d+$/.test(s)) return null
  return Math.min(Math.max(Number(s), 1), count)
}

// Rows a page of a long list can hold.
export const PAGE_SIZES = [25, 50, 100]
