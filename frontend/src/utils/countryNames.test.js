import { describe, it, expect } from 'vitest'
import { countryLabel, sortCountries } from './countryNames.js'
import tr from '../locales/countries.tr.json'

describe('countryLabel', () => {
  it('names a country in Turkish', () => {
    expect(countryLabel('Syrian Arab Republic', 'tr')).toBe('Suriye')
    expect(countryLabel('Democratic Republic of the Congo', 'tr')).toBe(
      'Kongo Demokratik Cumhuriyeti',
    )
    expect(countryLabel("Côte d'Ivoire", 'tr')).toBe('Fildişi Sahili')
    expect(countryLabel('Cyprus', 'tr')).toBe('Kıbrıs')
  })

  it('keeps the name as ReliefWeb writes it in English', () => {
    expect(countryLabel('Syrian Arab Republic', 'en')).toBe('Syrian Arab Republic')
  })

  it('writes Palestine in English and Filistin in Turkish', () => {
    expect(countryLabel('occupied Palestinian territory', 'en')).toBe('Palestine')
    expect(countryLabel('occupied Palestinian territory', 'tr')).toBe('Filistin')
  })

  it('shows a country it has no Turkish name for as it is', () => {
    expect(countryLabel('Atlantis', 'tr')).toBe('Atlantis')
    expect(countryLabel('', 'tr')).toBe('')
  })

  it('has a Turkish name for every country, none of them empty', () => {
    expect(Object.keys(tr).length).toBeGreaterThan(190)
    for (const [name, label] of Object.entries(tr)) {
      expect(label.trim(), name).not.toBe('')
    }
  })
})

describe('sortCountries', () => {
  const some = ['Chad', 'Chile', 'Cyprus', 'Iran', 'Spain', 'Sudan', 'Türkiye', 'Uganda']

  it('orders by the Turkish name in Turkish, with Ç, İ and Ş in their places', () => {
    const shown = sortCountries(some, 'tr').map((c) => countryLabel(c, 'tr'))
    expect(shown).toEqual([
      'Çad',
      'İran',
      'İspanya',
      'Kıbrıs',
      'Sudan',
      'Şili',
      'Türkiye',
      'Uganda',
    ])
  })

  it('puts Palestine among the P names in English', () => {
    const given = ['Oman', 'occupied Palestinian territory', 'Pakistan', 'Panama']
    expect(sortCountries(given, 'en')).toEqual([
      'Oman',
      'Pakistan',
      'occupied Palestinian territory',
      'Panama',
    ])
  })

  it('keeps the English order in English and leaves the list it was given alone', () => {
    const given = ['Sudan', 'Chad']
    expect(sortCountries(given, 'en')).toEqual(['Chad', 'Sudan'])
    expect(given).toEqual(['Sudan', 'Chad'])
  })
})
