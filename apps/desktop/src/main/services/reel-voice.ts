import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { and, desc, eq } from 'drizzle-orm'
import type { ReelRecording, ReelVoiceSource, VoiceRecording } from '../../shared/voice'
import { voiceProblem, voiceSegments, type ReelVoice } from '../rendering/voice'
import { assetPath, getAsset, importAsset, VOICE_MIME } from '../storage/assets'
import { assets, type Asset } from '../storage/schema'
import type { Store } from '../storage/store'
import { StudioFailure } from './studio-media'

// Recordings of a voice, kept as audio assets (ADR 0010). The library, the drafts and MCP never see them.

const recordingOf = ({ mime, voice }: Asset): VoiceRecording | undefined => mime === VOICE_MIME && voice && 'texts' in voice ? voice : undefined

/** Newest first. ponytail: reads every recording of the workspace; index the texts if someone ever has thousands. */
const recordings = (store: Store, workspaceId: string): Asset[] => store.db.select().from(assets)
  .where(and(eq(assets.workspaceId, workspaceId), eq(assets.mime, VOICE_MIME))).orderBy(desc(assets.id)).all()

export const lastVoiceId = (store: Store, workspaceId: string): string | null =>
  recordings(store, workspaceId).map(recordingOf).find(Boolean)?.voiceId ?? null

async function readRecording(store: Store, { workspaceId, sha256, size }: Asset): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = new Uint8Array(await readFile(assetPath(store, workspaceId, sha256)))
  if (bytes.length !== size || createHash('sha256').update(bytes).digest('hex') !== sha256) throw new StudioFailure('assetMissing')
  return bytes
}

const segmentsOf = ({ texts, alignment }: VoiceRecording) => alignment && voiceSegments(texts, alignment)

function toRecording(asset: Asset, voice: VoiceRecording, mp3: Uint8Array<ArrayBuffer>): ReelRecording {
  const { voiceId, voiceName, texts, characterCost } = voice
  return { assetId: asset.id, voiceId, voiceName, texts, characterCost, problem: voiceProblem(segmentsOf(voice)), mp3 }
}

/** The latest usable recording of these texts by this voice, so nobody pays twice for it. Without one, the latest that a Reel cannot use. A damaged file does not count. */
export async function findRecording(
  store: Store, workspaceId: string, { model, voiceId, texts }: Pick<VoiceRecording, 'model' | 'voiceId' | 'texts'>
): Promise<ReelRecording | undefined> {
  const wanted = JSON.stringify([model, voiceId, texts])
  let unusable: ReelRecording | undefined
  for (const asset of recordings(store, workspaceId)) {
    const voice = recordingOf(asset)
    if (!voice || JSON.stringify([voice.model, voice.voiceId, voice.texts]) !== wanted) continue
    const mp3 = await readRecording(store, asset).catch(() => undefined)
    const found = mp3 && toRecording(asset, voice, mp3)
    if (found && !found.problem) return found
    unusable ??= found
  }
  return unusable
}

export async function saveRecording(store: Store, workspaceId: string, voice: VoiceRecording, mp3: Uint8Array<ArrayBuffer>): Promise<ReelRecording> {
  const directory = join(store.dataDir, 'tmp')
  const path = join(directory, `voice-${randomUUID()}.mp3`)
  await mkdir(directory, { recursive: true })
  try {
    await writeFile(path, mp3, { flag: 'wx' })
    const asset = await importAsset(store, workspaceId, path, { mime: VOICE_MIME, origin: 'generated', voice })
    return toRecording(asset, voice, mp3)
  } finally {
    await rm(path, { force: true })
  }
}

/** The voice for a render, and what the Reel must remember about it. */
export async function loadReelVoice(
  store: Store, workspaceId: string, assetId: string, scenes: number
): Promise<{ audio: ReelVoice; source: ReelVoiceSource }> {
  const asset = getAsset(store, workspaceId, assetId)
  const recording = asset && recordingOf(asset)
  if (!recording) throw new StudioFailure('assetMissing')
  const segments = segmentsOf(recording)
  if (!segments || voiceProblem(segments) || segments.length !== scenes) throw new StudioFailure('renderVoiceInvalid')
  const { synthetic, provider, model, voiceId, voiceName } = recording
  return {
    audio: { mp3: await readRecording(store, asset), segments },
    source: { synthetic, provider, model, voiceId, voiceName, sourceAssetId: asset.id }
  }
}
