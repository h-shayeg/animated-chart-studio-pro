import { afterEach, expect, it, vi } from 'vitest'

import { saveCsv, saveFile } from './download'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function watchLinks() {
  const clicked: { href: string; download: string }[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push({ href: this.href, download: this.download })
  })
  return clicked
}

it('saves a file and frees its address only after the browser has taken it', () => {
  vi.useFakeTimers()
  const create = vi.fn(() => 'blob:file-1')
  const revoke = vi.fn()
  vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke })
  const clicked = watchLinks()

  saveCsv('peaks.csv', 'position\n28.44\n')

  expect(clicked).toEqual([{ href: 'blob:file-1', download: 'peaks.csv' }])
  const blob = (create.mock.calls[0] as unknown as [Blob])[0]
  expect(blob.type).toBe('text/csv;charset=utf-8')
  expect(revoke).not.toHaveBeenCalled()
  vi.advanceTimersByTime(10_000)
  expect(revoke).toHaveBeenCalledWith('blob:file-1')
})

it('saves a picture given as a data address as it is', () => {
  const create = vi.fn()
  vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: vi.fn() })
  const clicked = watchLinks()

  saveFile('data:image/png;base64,AAAA', 'chart.png')

  expect(clicked).toEqual([{ href: 'data:image/png;base64,AAAA', download: 'chart.png' }])
  expect(create).not.toHaveBeenCalled()
})
