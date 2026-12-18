// The app:// protocol must never serve a file outside the renderer build (SECURITY.md, B1).
import { join, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveRendererFile } from './renderer-file'

const root = resolve('renderer-root')

describe('resolveRendererFile', () => {
  it('serves files inside the renderer root', () => {
    expect(resolveRendererFile(root, 'app://renderer/index.html')).toBe(join(root, 'index.html'))
    expect(resolveRendererFile(root, 'app://renderer/assets/a%20b.js')).toBe(join(root, 'assets', 'a b.js'))
    expect(resolveRendererFile(root, 'app://renderer/../../x.js')).toBe(join(root, 'x.js'))
  })

  it.each([
    'app://renderer/..%2f..%2fsecret.txt',
    'app://renderer/assets/..%2f..%2f..%2fsecret.txt',
    'app://renderer/%2fetc%2fpasswd',
    'app://renderer/%E0%A4%A',
    'app://renderer/',
    'app://other/index.html',
    'file://renderer/index.html'
  ])('rejects %s', (url) => {
    expect(resolveRendererFile(root, url)).toBeNull()
  })

  // On Windows these are separators and drive letters; on POSIX they are plain file names.
  it.each(['app://renderer/..%5c..%5csecret.txt', 'app://renderer/C:%5cWindows%5cwin.ini'])(
    'never leaves the root for %s',
    (url) => {
      const file = resolveRendererFile(root, url)
      expect(file === null || file.startsWith(root + sep)).toBe(true)
      if (process.platform === 'win32') expect(file).toBeNull()
    }
  )
})
