import { z } from 'zod'
import type { ApiKeyStatus } from '../shared/ai-provider'
import type { SecretStore } from './agents/secret-store'
import { createHandler, type IpcHandlers } from './ipc'

/** The three channels of one API key. It crosses IPC once, renderer to main, and is never returned (ADR 0006). */
export function registerApiKey(
  ipc: IpcHandlers, origins: readonly string[], secrets: SecretStore, channels: { inspect: string; set: string; clear: string }
): void {
  async function status(): Promise<ApiKeyStatus> {
    return { configured: await secrets.isConfigured(), encryptionAvailable: secrets.isEncryptionAvailable() }
  }
  ipc.handle(channels.inspect, createHandler(origins, z.tuple([]), status))
  ipc.handle(channels.set, createHandler(origins, z.tuple([z.string().max(1024)]), async (key) => {
    const saved = await secrets.save(key)
    return { saved, ...(await status()) }
  }))
  ipc.handle(channels.clear, createHandler(origins, z.tuple([]), async () => {
    await secrets.clear()
    return status()
  }))
}
