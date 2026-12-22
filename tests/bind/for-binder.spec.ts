import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import {
  createApp,
  defineComponent,
  html,
  observerCount,
  ref,
  RegorConfig,
  sref,
} from '../../src'
import { warningHandler } from '../../src/log/warnings'

const texts = (root: HTMLElement) =>
  [...root.querySelectorAll('li')].map((x) => x.textContent)

const row = (id: string) => ref({ id, name: id })

let originalWarning: (...args: unknown[]) => void

beforeEach(() => {
  originalWarning = warningHandler.warning
  warningHandler.warning = vi.fn()
})

afterEach(() => {
  warningHandler.warning = originalWarning
})

test('r-for reorders mounted-ahead items and shrinks tail correctly', () => {
  const root = document.createElement('div')
  const items = ref([row('a'), row('b'), row('c'), row('d')])

  createApp(
    { items },
    {
      element: root,
      template: html`<ul>
        <li r-for="{ id, name } in items" :key="id">{{ name }}</li>
      </ul>`,
    },
  )

  items().splice(0, 2)
  expect(texts(root)).toStrictEqual(['c', 'd'])
})

test('r-for uses replace path when growth threshold is zero', () => {
  const root = document.createElement('div')
  const items = ref([row('a'), row('b')])
  const config = new RegorConfig()
  config.forGrowThreshold = 0

  createApp(
    { items },
    {
      element: root,
      template: html`<ul>
        <li r-for="{ id, name } in items" :key="id">{{ name }}</li>
      </ul>`,
    },
    config,
  )

  items().splice(0, 2, row('x'), row('a'))
  expect(texts(root)).toStrictEqual(['x', 'a'])
})

test('r-for grows and then shrinks around forGrowThreshold', () => {
  const root = document.createElement('div')
  const items = ref([row('a'), row('b')])
  const config = new RegorConfig()
  config.forGrowThreshold = 2

  createApp(
    { items },
    {
      element: root,
      template: html`<ul>
        <li r-for="{ id, name } in items" :key="id">{{ name }}</li>
      </ul>`,
    },
    config,
  )

  items().splice(0, 0, row('x'))
  items().push(row('y'))
  expect(texts(root)).toStrictEqual(['x', 'a', 'b', 'y'])

  items().splice(0, items().length, row('a'))
  expect(texts(root)).toStrictEqual(['a'])
})

test('r-for supports nullable iterable list', () => {
  const root = document.createElement('div')
  const list = ref<any>(null)

  createApp(
    { list },
    {
      element: root,
      template: html`<ul>
        <li r-for="x in list">{{ x }}</li>
      </ul>`,
    },
  )

  expect(texts(root)).toStrictEqual([])
  list([ref('k')])
  expect(texts(root)).toStrictEqual(['k'])
})

test('r-for supports function-backed iterable list', () => {
  const root = document.createElement('div')
  const list = ref<any[]>([ref('a')])
  const asFn = () => list()

  createApp(
    { asFn, list },
    {
      element: root,
      template: html`<ul>
        <li r-for="x in asFn">{{ x }}</li>
      </ul>`,
    },
  )

  expect(texts(root)).toStrictEqual(['a'])
})

test('r-for supports non-hash index variable name', () => {
  const root = document.createElement('div')
  const list = ref([ref('a'), ref('b')])

  createApp(
    { list },
    {
      element: root,
      template: html`<ul>
        <li r-for="item, index in list">{{ index }}:{{ item }}</li>
      </ul>`,
    },
  )

  expect(texts(root)).toStrictEqual(['0:a', '1:b'])
})

test('r-for warns for missing and invalid expressions', () => {
  const root = document.createElement('div')

  createApp(
    { items: ref([ref('a')]) },
    {
      element: root,
      template: html`<div r-for></div>
        <div r-for="broken"></div>`,
    },
  )

  expect(warningHandler.warning).toHaveBeenCalled()
})

test('r-for renders simple r-text list', () => {
  const root = document.createElement('div')
  const rows = ref([ref({ label: 'A' }), ref({ label: 'B' })])

  createApp(
    { rows },
    {
      element: root,
      template: html`<ul>
        <li r-for="row in rows" r-text="row.label"></li>
      </ul>`,
    },
  )

  expect(texts(root)).toStrictEqual(['A', 'B'])
  rows()[1](ref({ label: 'B2' }))
  expect(texts(root)).toStrictEqual(['A', 'B2'])
})

test('r-for keeps same-key rows and retargets bindings to replacement refs', () => {
  const root = document.createElement('div')
  const rows = ref([ref({ id: 1, label: 'A' }), ref({ id: 2, label: 'B' })])
  const first = rows()[0]
  const select = vi.fn()

  const app = createApp(
    { rows, select },
    {
      element: root,
      template: html`<ul>
        <li r-for="row in rows" :key="row.id">
          <button @click="select(row)" r-text="row.label"></button>
          <input r-model="row.label" />
          <input />
        </li>
      </ul>`,
    },
  )

  const [a, b] = root.querySelectorAll('li')
  const button = a.querySelector('button')!
  const [bound, local] = a.querySelectorAll('input')
  local.value = 'draft'
  expect(bound.value).toBe('A')
  const nextRows = [ref({ id: 1, label: 'A1' }), ref({ id: 2, label: 'B1' })]
  rows(nextRows)
  expect(root.querySelectorAll('li')[0]).toBe(a)
  expect(root.querySelectorAll('li')[1]).toBe(b)
  expect(a.querySelectorAll('input')[1]).toBe(local)
  expect(local.value).toBe('draft')
  expect(bound.value).toBe('A1')
  expect(button.textContent).toBe('A1')
  expect(observerCount(first().label)).toBe(0)

  nextRows[0]().label.value = 'A2'
  expect(bound.value).toBe('A2')
  bound.value = 'edited'
  bound.dispatchEvent(new Event('input'))
  expect(nextRows[0]().label()).toBe('edited')
  expect(first().label()).toBe('A')
  button.click()
  expect(select.mock.calls[0][0]).toBe(nextRows[0]())
  app.unbind()
  expect(observerCount(nextRows[0]().label)).toBe(0)
})

test('r-for leaves unrelated pending edits alone when a keyed row changes', () => {
  const root = document.createElement('div')
  const items = sref([{ id: 1, name: 'first' }])
  const draft = sref('')
  createApp(
    { items, draft },
    {
      element: root,
      template: html`<div r-for="item in items" :key="item.id">
        <input r-model.lazy="draft" :placeholder="item.name" />
      </div>`,
    },
  )

  const input = root.querySelector('input')!
  input.value = 'in progress'
  items([{ id: 1, name: 'next' }])
  expect(input.getAttribute('placeholder')).toBe('next')
  expect(input.value).toBe('in progress')
  expect(draft()).toBe('')
})

test('r-for moves existing keyed nodes when plain objects are replaced and reordered', () => {
  const root = document.createElement('div')
  const items = sref([
    { id: 1, name: 'A' },
    { id: 2, name: 'B' },
    { id: 3, name: 'C' },
    { id: 4, name: 'D' },
  ])
  createApp(
    { items },
    {
      element: root,
      template: html`<ul>
        <li
          r-for="item, #i in items"
          :key="item.id"
          r-text="i + ':' + item.name"
        ></li>
      </ul>`,
    },
  )

  const [a, b, c, d] = root.querySelectorAll('li')
  items([
    { id: 3, name: 'C1' },
    { id: 2, name: 'B1' },
    { id: 5, name: 'E1' },
    { id: 4, name: 'D1' },
  ])
  const nodes = root.querySelectorAll('li')
  expect(nodes[0]).toBe(c)
  expect(nodes[1]).toBe(b)
  expect(nodes[2]).not.toBe(a)
  expect(nodes[3]).toBe(d)
  expect(texts(root)).toStrictEqual(['0:C1', '1:B1', '2:E1', '3:D1'])
})

test('r-for moves and removes the current nodes of a keyed component', () => {
  const root = document.createElement('div')
  const listRow = defineComponent(
    html`<input /> <b r-if="item.visible" r-text="item.label"></b>`,
    ['item'],
  )
  const items = ref([
    { id: 1, label: 'A', visible: false },
    { id: 2, label: 'B', visible: true },
  ])
  createApp(
    { items, components: { listRow } },
    {
      element: root,
      template: html`<ListRow
        r-for="item in items"
        :key="item.id"
        :item="item"
      />`,
    },
  )

  const [a, b] = root.querySelectorAll('input')
  const labels = () => [...root.querySelectorAll('b')].map((x) => x.textContent)
  expect(labels()).toStrictEqual(['B'])
  const nextB = ref({ id: 2, label: 'B1', visible: false })
  items([nextB, ref({ id: 1, label: 'A1', visible: true })])
  expect(root.querySelectorAll('input')[0]).toBe(b)
  expect(root.querySelectorAll('input')[1]).toBe(a)
  expect(labels()).toStrictEqual(['A1'])

  nextB().visible(true)
  items([nextB])
  expect(labels()).toStrictEqual(['B1'])
})

test('r-for retargets destructured aliases without replacing the input', () => {
  const root = document.createElement('div')
  const original = row('a')
  const rows = ref([original])
  createApp(
    { rows },
    {
      element: root,
      template: html`<input
        r-for="{ id, name } in rows"
        key="id"
        r-model="name"
      />`,
    },
  )

  const input = root.querySelector('input')!
  const replacement = ref({ id: 'a', name: 'next' })
  rows([replacement])
  expect(root.querySelector('input')).toBe(input)
  expect(input.value).toBe('next')
  input.value = 'edited'
  input.dispatchEvent(new Event('input'))
  expect(replacement().name()).toBe('edited')
  expect(original().name()).toBe('a')
})

test('r-for keeps reactivity for simple r-text and :class template', () => {
  const root = document.createElement('div')
  const rows = ref([
    ref({ id: 1, label: 'A', kind: 'k-a' }),
    ref({ id: 2, label: 'B', kind: 'k-b' }),
  ])

  createApp(
    { rows },
    {
      element: root,
      template: html`<ul>
        <li r-for="row in rows" :key="row.id">
          <span r-text="row.label"></span>
          <span :class="row.kind">x</span>
        </li>
      </ul>`,
    },
  )

  const spans = [...root.querySelectorAll('li > span')]
  const text = spans.filter((_, i) => i % 2 === 0).map((x) => x.textContent)
  const classes = spans.filter((_, i) => i % 2 === 1).map((x) => x.className)
  expect(text).toStrictEqual(['A', 'B'])
  expect(classes).toStrictEqual(['k-a', 'k-b'])

  rows()[0](ref({ ...rows()[0](), label: 'A2' }))
  rows()[1](ref({ ...rows()[1](), kind: 'k-b2' }))

  const nextSpans = [...root.querySelectorAll('li > span')]
  const nextText = nextSpans
    .filter((_, i) => i % 2 === 0)
    .map((x) => x.textContent)
  const nextClasses = nextSpans
    .filter((_, i) => i % 2 === 1)
    .map((x) => x.className)
  expect(nextText).toStrictEqual(['A2', 'B'])
  expect(nextClasses).toStrictEqual(['k-a', 'k-b2'])
})

test('r-for fallback diff handles duplicate keys and mixed insert/remove updates', () => {
  const root = document.createElement('div')
  const rows = ref([
    ref({ id: 1, name: 'a' }),
    ref({ id: 2, name: 'b' }),
    ref({ id: 3, name: 'c' }),
    ref({ id: 4, name: 'd' }),
    ref({ id: 5, name: 'e' }),
  ])
  const config = new RegorConfig()
  config.forGrowThreshold = 3

  const app = createApp(
    { rows },
    {
      element: root,
      template: html`<ul>
        <li r-for="row in rows" :key="row.id">{{ row.name }}</li>
      </ul>`,
    },
    config,
  )

  // Duplicate keys force keyed patcher fallback.
  rows([
    ref({ id: 3, name: 'c1' }),
    ref({ id: 3, name: 'c2' }),
    ref({ id: 5, name: 'e1' }),
  ])
  expect(texts(root)).toStrictEqual(['c1', 'c2', 'e1'])

  // Exercise fallback grow/insert paths.
  rows([
    ref({ id: 3, name: 'c1' }),
    ref({ id: 9, name: 'x1' }),
    ref({ id: 9, name: 'x2' }),
    ref({ id: 5, name: 'e1' }),
    ref({ id: 10, name: 'z' }),
  ])
  expect(texts(root)).toStrictEqual(['c1', 'x1', 'x2', 'e1', 'z'])

  // Only one of the two previous rows with key 9 can survive the reorder.
  rows([ref({ id: 9, name: 'x3' }), ref({ id: 3, name: 'c3' })])
  expect(texts(root)).toStrictEqual(['x3', 'c3'])
  app.unbind()
})

test('r-for supports array destructuring list aliases', () => {
  const root = document.createElement('div')
  const rows = ref([ref(['Alice', 30]), ref(['Bob', 25])])
  const app = createApp(
    { rows },
    {
      element: root,
      template: html`<ul>
        <li r-for="[name, age] in rows">{{ name }}-{{ age }}</li>
      </ul>`,
    },
  )

  expect(texts(root)).toStrictEqual(['Alice-30', 'Bob-25'])
  app.unbind()
})

test('r-for fallback replace path is used when growth threshold is zero', () => {
  const root = document.createElement('div')
  const rows = ref([ref({ id: 1, name: 'a' }), ref({ id: 2, name: 'b' })])
  const config = new RegorConfig()
  config.forGrowThreshold = 0

  createApp(
    { rows },
    {
      element: root,
      template: html`<ul>
        <li r-for="row in rows" :key="row.id">{{ row.name }}</li>
      </ul>`,
    },
    config,
  )

  // Duplicate key forces keyed diff fallback; zero threshold forces replace path.
  rows([
    ref({ id: 1, name: 'a1' }),
    ref({ id: 9, name: 'x1' }),
    ref({ id: 9, name: 'x2' }),
  ])

  expect(texts(root)).toStrictEqual(['a1', 'x1', 'x2'])
})
