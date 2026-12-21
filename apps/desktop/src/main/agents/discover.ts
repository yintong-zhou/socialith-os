import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'

export type DiscoveryDeps = {
  platform: NodeJS.Platform
  env: Record<string, string | undefined>
  homedir: string
  /** null when the path does not exist or cannot be read. */
  stat: (file: string) => Promise<{ isFile(): boolean; mode: number } | null>
}

const systemDeps = (): DiscoveryDeps => ({
  platform: process.platform,
  env: process.env,
  homedir: homedir(),
  stat: (file) => stat(file).catch(() => null)
})

/**
 * Finds the native `codex` or `claude` executable: system PATH first, then the installers' default folders.
 * Windows returns only an `.exe`, because adapters spawn without a shell and cannot run npm `.cmd` shims.
 * Returns an absolute path or null. Never runs the executable.
 */
export async function discoverExecutable(name: 'codex' | 'claude', deps: DiscoveryDeps = systemDeps()): Promise<string | null> {
  const windows = deps.platform === 'win32'
  const paths = windows ? path.win32 : path.posix
  const env = (key: string): string | undefined =>
    windows ? Object.entries(deps.env).find(([k]) => k.toUpperCase() === key)?.[1] : deps.env[key]
  const file = windows ? name + '.exe' : name

  const dirs = (env('PATH') ?? '').split(paths.delimiter).map((entry) => windows ? entry.replace(/^"(.*)"$/, '$1') : entry)
  if (windows) {
    dirs.push(paths.join(deps.homedir, '.local', 'bin')) // Claude Code native installer
    const local = env('LOCALAPPDATA')
    if (local) dirs.push(paths.join(local, 'Programs', 'OpenAI', 'Codex', 'bin')) // Codex Windows installer
  } else {
    dirs.push(paths.join(deps.homedir, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin')
  }

  for (const dir of dirs) {
    // Empty or relative entries resolve against the working directory: never trust them.
    // On Windows require a drive letter: `\dir` is drive-relative, and a UNC share can stall on the network.
    if (!dir || (windows ? !/^[a-z]:[\\/]/i.test(dir) : !paths.isAbsolute(dir))) continue
    const candidate = paths.join(dir, file)
    const info = await deps.stat(candidate)
    if (info?.isFile() && (windows || (info.mode & 0o111) !== 0)) return candidate
  }
  return null
}
