import { expect, test, vi } from 'vitest'

import { RegorConfig } from '../../src/app/RegorConfig'
import { warningHandler } from '../../src/log/warnings'
import { Parser } from '../../src/parser/Parser'
import { sref } from '../../src/reactivity/sref'

test.each(['n + n', 'n + n, n'])(
  'parser subscribes once for repeated reads in %s',
  (expression) => {
    const n = sref(1)
    const result = new Parser([{ n }], new RegorConfig()).__parse(expression)
    const update = vi.fn()
    result.subscribe(update)
    n(2)
    expect(update).toHaveBeenCalledTimes(1)
    expect(result.value()[0]).toBe(4)
    result.stop()
  },
)

test('parser warns on eval errors and keeps parse result stable', () => {
  const parser = new Parser(
    [
      {
        crash: () => {
          throw new Error('boom')
        },
      },
    ],
    new RegorConfig(),
  )
  const spy = vi.spyOn(warningHandler, 'warning').mockImplementation(() => {})
  try {
    const result = parser.__parse('crash()')
    expect(result.value().length).toBe(1)
    expect(result.value()[0]).toBeUndefined()
    expect(spy).toHaveBeenCalled()
  } finally {
    spy.mockRestore()
  }
})

test('parser warns on parse errors and still returns parse result shell', () => {
  const parser = new Parser([{}], new RegorConfig())
  const spy = vi.spyOn(warningHandler, 'warning').mockImplementation(() => {})
  try {
    const result = parser.__parse('a +')
    expect(Array.isArray(result.value())).toBe(true)
    expect(spy).toHaveBeenCalled()
  } finally {
    spy.mockRestore()
  }
})

test('parser returns deduplicated component selectors across contexts', () => {
  const parser = new Parser(
    [{ components: { C2: {} } }, { components: { C1: {}, C2: {} } }],
    new RegorConfig(),
  )
  expect(parser.__getComponentSelectors()).toEqual(['C1', 'C2'])
})
