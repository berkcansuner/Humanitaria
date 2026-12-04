import { describe, it, expect, afterEach } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'
import { i18n } from '../i18n/index.js'
import { setLocale } from '../i18n/locale.js'
import ListPager from './ListPager.vue'

let app
let host
let state
let events

function mount(initial) {
  state = reactive({ page: 1, pageCount: 383, pageSize: 50, ...initial })
  events = []
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () =>
      h(ListPager, {
        ...state,
        'onUpdate:page': (p) => {
          events.push(['page', p])
          state.page = p
        },
        'onUpdate:pageSize': (s) => events.push(['size', s]),
      }),
  })
  app.use(i18n).mount(host)
}

const pages = () =>
  [...host.querySelectorAll('.pager-pages > *')].map((el) =>
    el.classList.contains('pager-gap')
      ? '…'
      : el.textContent.trim() || el.getAttribute('aria-label'),
  )
const pageButton = (n) =>
  [...host.querySelectorAll('.pager-pages .pager-num')].find(
    (b) => b.textContent.trim() === String(n),
  )
const jumpBox = () => host.querySelector('.pager-jump input')
async function jumpTo(text) {
  jumpBox().value = text
  jumpBox().dispatchEvent(new Event('input'))
  jumpBox().dispatchEvent(new Event('change'))
  await nextTick()
}

afterEach(() => {
  app.unmount()
  host.remove()
  setLocale('en')
})

describe('ListPager', () => {
  it('keeps the first and last page in reach around the open one', () => {
    mount({ page: 8 })
    expect(pages()).toEqual(['Prev', '1', '…', '7', '8', '9', '…', '383', 'Next'])
    expect(pageButton(8).getAttribute('aria-current')).toBe('page')
    expect(pageButton(7).hasAttribute('aria-current')).toBe(false)
    expect(pageButton(383).getAttribute('aria-label')).toBe('Page 383')
  })

  it('goes to the last page in one click', async () => {
    mount({ page: 1 })
    pageButton(383).click()
    await nextTick()
    expect(events).toEqual([['page', 383]])
    expect(pages()).toEqual(['Prev', '1', '…', '379', '380', '381', '382', '383', 'Next'])
  })

  it('steps with the arrows and stops at either end', async () => {
    mount({ page: 1 })
    const [prev, next] = [
      host.querySelector('.pager-pages .pager-num:first-child'),
      host.querySelector('.pager-pages .pager-num:last-child'),
    ]
    expect(prev.disabled).toBe(true)
    next.click()
    await nextTick()
    expect(events).toEqual([['page', 2]])
    expect(prev.disabled).toBe(false)

    state.page = 383
    await nextTick()
    expect(next.disabled).toBe(true)
  })

  it('jumps to a typed page and empties the box', async () => {
    mount({ page: 1 })
    await jumpTo('120')
    expect(events).toEqual([['page', 120]])
    expect(jumpBox().value).toBe('')
  })

  it('takes a number past the end to the last page, and ignores other text', async () => {
    mount({ page: 1 })
    await jumpTo('9999')
    expect(events).toEqual([['page', 383]])
    await jumpTo('abc')
    await jumpTo('383')
    expect(events).toEqual([['page', 383]])
    expect(jumpBox().value).toBe('')
  })

  it('has no jump box when every page is already a button', () => {
    mount({ pageCount: 7 })
    expect(jumpBox()).toBeNull()
    expect(pages()).toEqual(['Prev', '1', '2', '3', '4', '5', '6', '7', 'Next'])
  })

  it('offers 25, 50 and 100 rows and marks the one in use', () => {
    mount()
    const sizes = [...host.querySelectorAll('.pager-size .pager-num')]
    expect(sizes.map((b) => b.textContent.trim())).toEqual(['25', '50', '100'])
    expect(sizes.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
    sizes[1].click()
    sizes[2].click()
    expect(events).toEqual([['size', 100]])
  })

  it('keeps the sizes when the list fits one page', () => {
    mount({ pageCount: 1 })
    expect(host.querySelector('.pager-pages')).toBeNull()
    expect(host.querySelectorAll('.pager-size .pager-num')).toHaveLength(3)
  })

  it('names its parts in Turkish', async () => {
    mount({ page: 8 })
    setLocale('tr')
    await nextTick()
    expect(host.querySelector('.pager-label').textContent).toBe('Sayfa başına')
    expect(host.querySelector('.pager-jump span').textContent).toBe('Sayfaya git')
    expect(pageButton(8).getAttribute('aria-label')).toBe('Sayfa 8')
  })
})
