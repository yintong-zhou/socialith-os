import { describe, expect, it } from 'vitest'
import { discoverExecutable, type DiscoveryDeps } from './discover'

/** A fake file system: path → mode. Directories and unknown paths are not files. */
function deps(platform: NodeJS.Platform, env: Record<string, string>, files: Record<string, number>, home: string): DiscoveryDeps & { seen: string[] } {
  const seen: string[] = []
  return {
    platform, env, homedir: home, seen,
    stat: async (file) => {
      seen.push(file)
      return file in files ? { isFile: () => files[file] !== 0o040755, mode: files[file]! } : null
    }
  }
}

describe('discoverExecutable on Windows', () => {
  const home = 'C:\\Users\\me'

  it('finds the .exe on PATH, whatever the key case', async () => {
    const fs = deps('win32', { Path: 'C:\\Tools;C:\\Codex\\bin' }, { 'C:\\Codex\\bin\\codex.exe': 0o644 }, home)
    expect(await discoverExecutable('codex', fs)).toBe('C:\\Codex\\bin\\codex.exe')
  })

  it('accepts quoted PATH entries', async () => {
    const fs = deps('win32', { PATH: '"C:\\Program Files\\Claude"' }, { 'C:\\Program Files\\Claude\\claude.exe': 0o644 }, home)
    expect(await discoverExecutable('claude', fs)).toBe('C:\\Program Files\\Claude\\claude.exe')
  })

  it('ignores npm .cmd shims', async () => {
    const npm = 'C:\\Users\\me\\AppData\\Roaming\\npm'
    const fs = deps('win32', { PATH: npm }, { [npm + '\\codex.cmd']: 0o644, [npm + '\\codex']: 0o644 }, home)
    expect(await discoverExecutable('codex', fs)).toBeNull()
  })

  it('falls back to the installers’ default folders', async () => {
    const claude = deps('win32', { PATH: '' }, { 'C:\\Users\\me\\.local\\bin\\claude.exe': 0o644 }, home)
    expect(await discoverExecutable('claude', claude)).toBe('C:\\Users\\me\\.local\\bin\\claude.exe')
    const local = 'C:\\Users\\me\\AppData\\Local'
    const codex = deps('win32', { LOCALAPPDATA: local }, { [local + '\\Programs\\OpenAI\\Codex\\bin\\codex.exe']: 0o644 }, home)
    expect(await discoverExecutable('codex', codex)).toBe(local + '\\Programs\\OpenAI\\Codex\\bin\\codex.exe')
  })

  it('prefers PATH over known folders', async () => {
    const fs = deps('win32', { PATH: 'D:\\bin' }, { 'D:\\bin\\claude.exe': 0o644, 'C:\\Users\\me\\.local\\bin\\claude.exe': 0o644 }, home)
    expect(await discoverExecutable('claude', fs)).toBe('D:\\bin\\claude.exe')
  })

  it('skips empty, relative, drive-relative, UNC and unexpanded entries and directories', async () => {
    const fs = deps('win32', { PATH: ';.;bin;\\tools;\\\\server\\share;%USERPROFILE%\\bin;C:\\dir' }, { 'C:\\dir\\codex.exe': 0o040755 }, home)
    expect(await discoverExecutable('codex', fs)).toBeNull()
    expect(fs.seen).toEqual(['C:\\dir\\codex.exe', 'C:\\Users\\me\\.local\\bin\\codex.exe'])
  })
})

describe.each(['darwin', 'linux'] as const)('discoverExecutable on %s', (platform) => {
  const home = '/home/me'

  it('finds an executable file on PATH', async () => {
    const fs = deps(platform, { PATH: '/usr/bin:/opt/codex/bin' }, { '/opt/codex/bin/codex': 0o755 }, home)
    expect(await discoverExecutable('codex', fs)).toBe('/opt/codex/bin/codex')
  })

  it('requires an executable bit', async () => {
    const fs = deps(platform, { PATH: '/usr/bin' }, { '/usr/bin/claude': 0o644 }, home)
    expect(await discoverExecutable('claude', fs)).toBeNull()
  })

  it.each(['/home/me/.local/bin/claude', '/opt/homebrew/bin/claude', '/usr/local/bin/claude'])('falls back to %s', async (file) => {
    const fs = deps(platform, {}, { [file]: 0o755 }, home)
    expect(await discoverExecutable('claude', fs)).toBe(file)
  })

  it('skips empty and relative PATH entries', async () => {
    const fs = deps(platform, { PATH: ':.:bin:/x' }, { 'codex': 0o755, './codex': 0o755, 'bin/codex': 0o755 }, home)
    expect(await discoverExecutable('codex', fs)).toBeNull()
    expect(fs.seen[0]).toBe('/x/codex')
  })

  it('returns null when nothing is installed', async () => {
    expect(await discoverExecutable('codex', deps(platform, { PATH: '/usr/bin' }, {}, home))).toBeNull()
  })
})
