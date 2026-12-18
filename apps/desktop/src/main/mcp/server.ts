import { win32 } from 'node:path'
import {
  INTERNAL_ERROR,
  McpServer,
  ProtocolError,
  ResourceNotFoundError,
  ResourceTemplate,
  type ReadResourceResult,
  type ToolAnnotations,
  type ToolErrorResult,
  type ToolResultWithStructuredContent
} from '@modelcontextprotocol/server'
import { z } from 'zod'
import { version } from '../../../package.json'
import {
  ServiceError,
  archiveDraft,
  createDraft,
  createDraftInput,
  draftIdInput,
  draftSchema,
  getDraft,
  getWorkspace,
  listDrafts,
  reviseDraft,
  updateDraftInput,
  workspaceSchema
} from '../services/drafts'
import { listAssets } from '../storage/assets'
import type { Store } from '../storage/store'

const emptyInput = z.strictObject({})
const assetSchema = z.strictObject({
  id: z.string(),
  workspaceId: z.string(),
  sha256: z.string(),
  size: z.number().int().nonnegative(),
  mime: z.string(),
  originalName: z.string().nullable(),
  origin: z.enum(['imported', 'generated']),
  createdAt: z.iso.datetime()
})
const assetsOutput = z.strictObject({ assets: z.array(assetSchema) })
const draftsOutput = z.strictObject({ drafts: z.array(draftSchema) })

const readOnly: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
}

const versionWrite: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false
}

const archiveWrite: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false
}

const jsonMimeType = 'application/json'
const workspaceUri = 'socialith://workspace'
const draftsUri = 'socialith://drafts'

function safeMessage(error: unknown): string {
  return error instanceof ServiceError ? error.message : 'Request failed'
}

function toolResult<Output extends Record<string, unknown>>(
  schema: z.ZodType<Output>,
  operation: () => Output
): ToolResultWithStructuredContent<Output> | ToolErrorResult {
  try {
    const structuredContent = schema.parse(operation())
    return {
      structuredContent,
      content: [{ type: 'text', text: JSON.stringify(structuredContent) }]
    }
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: safeMessage(error) }] }
  }
}

function jsonResource(uri: URL, read: () => unknown): ReadResourceResult {
  try {
    return { contents: [{ uri: uri.href, mimeType: jsonMimeType, text: JSON.stringify(read()) }] }
  } catch (error) {
    if (error instanceof ServiceError && error.code === 'NOT_FOUND') {
      throw new ResourceNotFoundError(uri.href, error.message)
    }
    throw new ProtocolError(INTERNAL_ERROR, safeMessage(error))
  }
}

function readAssetMetadata(store: Store, workspaceId: string): z.infer<typeof assetsOutput> {
  const assets = listAssets(store, workspaceId).map((asset) => ({
    id: asset.id,
    workspaceId: asset.workspaceId,
    sha256: asset.sha256,
    size: asset.size,
    mime: asset.mime,
    originalName: asset.originalName === null ? null : win32.basename(asset.originalName),
    origin: asset.origin,
    createdAt: new Date(asset.createdAt).toISOString()
  }))
  return { assets }
}

function registerReadTools(server: McpServer, store: Store, workspaceId: string): void {
  server.registerTool(
    'get_workspace',
    {
      description: 'Read the connected workspace.',
      inputSchema: emptyInput,
      outputSchema: workspaceSchema,
      annotations: readOnly
    },
    () => toolResult(workspaceSchema, () => getWorkspace(store, workspaceId))
  )
  server.registerTool(
    'list_assets',
    {
      description: 'List media metadata in the connected workspace.',
      inputSchema: emptyInput,
      outputSchema: assetsOutput,
      annotations: readOnly
    },
    () => toolResult(assetsOutput, () => readAssetMetadata(store, workspaceId))
  )
  server.registerTool(
    'list_drafts',
    {
      description: 'List active drafts in the connected workspace.',
      inputSchema: emptyInput,
      outputSchema: draftsOutput,
      annotations: readOnly
    },
    () => toolResult(draftsOutput, () => ({ drafts: listDrafts(store, workspaceId) }))
  )
  server.registerTool(
    'get_draft',
    {
      description: 'Read a draft and its latest version.',
      inputSchema: draftIdInput,
      outputSchema: draftSchema,
      annotations: readOnly
    },
    ({ draftId }) => toolResult(draftSchema, () => getDraft(store, workspaceId, draftId))
  )
}

function registerWriteTools(server: McpServer, store: Store, workspaceId: string): void {
  server.registerTool(
    'create_draft',
    {
      description: 'Create a draft in the connected workspace.',
      inputSchema: createDraftInput,
      outputSchema: draftSchema,
      annotations: versionWrite
    },
    (input) => toolResult(draftSchema, () => createDraft(store, workspaceId, input))
  )
  server.registerTool(
    'update_draft',
    {
      description: 'Add a new version to an active draft.',
      inputSchema: updateDraftInput,
      outputSchema: draftSchema,
      annotations: versionWrite
    },
    (input) => toolResult(draftSchema, () => reviseDraft(store, workspaceId, input))
  )
  server.registerTool(
    'archive_draft',
    {
      description: 'Archive a draft and keep its version history.',
      inputSchema: draftIdInput,
      outputSchema: draftSchema,
      annotations: archiveWrite
    },
    ({ draftId }) => toolResult(draftSchema, () => archiveDraft(store, workspaceId, draftId))
  )
}

function registerResources(server: McpServer, store: Store, workspaceId: string): void {
  server.registerResource('workspace', workspaceUri, { mimeType: jsonMimeType }, (uri) =>
    jsonResource(uri, () => workspaceSchema.parse(getWorkspace(store, workspaceId)))
  )

  const drafts = new ResourceTemplate(`${draftsUri}/{draftId}`, {
    list: () => {
      try {
        return {
          resources: listDrafts(store, workspaceId).map(({ id }) => ({
            uri: `${draftsUri}/${id}`,
            name: `Draft ${id}`
          }))
        }
      } catch (error) {
        throw new ProtocolError(INTERNAL_ERROR, safeMessage(error))
      }
    }
  })
  server.registerResource('draft', drafts, { mimeType: jsonMimeType }, (uri, variables) => {
    const input = draftIdInput.safeParse({ draftId: variables.draftId })
    if (!input.success) throw new ResourceNotFoundError(uri.href, 'Draft not found')
    return jsonResource(uri, () => draftSchema.parse(getDraft(store, workspaceId, input.data.draftId)))
  })
}

export function createMcpServer(store: Store, workspaceId: string): McpServer {
  const server = new McpServer(
    { name: 'SocialithOS', version },
    {
      capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
      // The largest valid input has three fields and 20 attachment IDs.
      maxToolInputElements: 32
    }
  )
  registerReadTools(server, store, workspaceId)
  registerWriteTools(server, store, workspaceId)
  registerResources(server, store, workspaceId)
  return server
}
