import tr from '../locales/countries.tr.json'

// Country names arrive as ReliefWeb writes them, in English ("Syrian Arab
// Republic"), and that spelling is what the server filters on. The interface shows
// them in its own language; ReliefWeb's name stays the value that is sent.
// English keeps ReliefWeb's names but for the ones written out here.
const NAMES = {
  tr,
  en: { 'occupied Palestinian territory': 'Palestine' },
}

/** A country's name in the interface language; a name the language has no entry
 * for is shown as ReliefWeb writes it. */
export function countryLabel(name, locale) {
  const names = NAMES[locale]
  return (names && names[name]) || name
}

/** Countries in the alphabetical order of the interface language, by the name
 * shown ("Çad" among the Ç's in Turkish, not where "Chad" stood). */
export function sortCountries(countries, locale) {
  const collator = new Intl.Collator(locale)
  return [...countries].sort((a, b) =>
    collator.compare(countryLabel(a, locale), countryLabel(b, locale)),
  )
}
