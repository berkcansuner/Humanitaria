import { describe, it, expect } from 'vitest'
import { pageWindow, clampPage } from './pageWindow.js'

describe('pageWindow', () => {
  it('lists every page when there are seven or fewer', () => {
    expect(pageWindow(1, 1)).toEqual([1])
    expect(pageWindow(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('always shows the first and last page, with the current one between its neighbours', () => {
    expect(pageWindow(8, 383)).toEqual([1, 'gap', 7, 8, 9, 'gap', 383])
  })

  it('runs unbroken from the start while the current page is near it', () => {
    expect(pageWindow(1, 383)).toEqual([1, 2, 3, 4, 5, 'gap', 383])
    expect(pageWindow(4, 383)).toEqual([1, 2, 3, 4, 5, 'gap', 383])
    expect(pageWindow(5, 383)).toEqual([1, 'gap', 4, 5, 6, 'gap', 383])
  })

  it('runs unbroken to the end while the current page is near it', () => {
    expect(pageWindow(383, 383)).toEqual([1, 'gap', 379, 380, 381, 382, 383])
    expect(pageWindow(380, 383)).toEqual([1, 'gap', 379, 380, 381, 382, 383])
    expect(pageWindow(379, 383)).toEqual([1, 'gap', 378, 379, 380, 'gap', 383])
  })

  it('keeps seven slots on every page past seven, so the row does not shift', () => {
    for (let page = 1; page <= 40; page++) expect(pageWindow(page, 40)).toHaveLength(7)
  })
})

describe('clampPage', () => {
  it('reads a typed page number', () => {
    expect(clampPage('8', 383)).toBe(8)
    expect(clampPage(' 12 ', 383)).toBe(12)
  })

  it('pulls a number outside the list to its nearest end', () => {
    expect(clampPage('0', 383)).toBe(1)
    expect(clampPage('9999', 383)).toBe(383)
  })

  it('has no page for text that is not a whole number', () => {
    expect(clampPage('', 383)).toBeNull()
    expect(clampPage('abc', 383)).toBeNull()
    expect(clampPage('3.5', 383)).toBeNull()
    expect(clampPage('-2', 383)).toBeNull()
  })
})
