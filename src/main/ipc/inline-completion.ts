import { app, ipcMain } from 'electron'
import {
  INLINE_COMPLETION_CHANNELS,
  INLINE_COMPLETION_MAX_PREFIX_CHARS,
  INLINE_COMPLETION_MAX_SUFFIX_CHARS,
  getInlineCompletionMode,
  type InlineCompletionRequest,
  type InlineCompletionResponse
} from '../../shared/editor/inline-completion/inline-completion-types'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { InlineCompletionService } from '../inline-completion/inline-completion-service'
import {
  resolveInlineCompletionLaunch,
  type InlineCompletionLaunchDeps
} from '../inline-completion/claude-completion-launch'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'

const MAX_ID_CHARS = 64
const MAX_PATH_CHARS = 4_096

export type InlineCompletionSettingsSource = {
  getSettings: () => GlobalSettings
  onSettingsChanged?: (listener: (updates: Partial<GlobalSettings>) => void) => () => void
}

export function registerInlineCompletionHandlers(
  store: InlineCompletionSettingsSource,
  agentEnv: InlineCompletionLaunchDeps['agentEnv'],
  ipc: IpcHandleRegistrar = ipcMain
): void {
  const getSettings = (): GlobalSettings => store.getSettings()
  const service = new InlineCompletionService({
    getSettings,
    resolveLaunch: () => resolveInlineCompletionLaunch({ getSettings, agentEnv })
  })
  // Switched off, the warm processes go at once instead of idling out their minutes.
  store.onSettingsChanged?.((updates) => {
    if ('editorInlineCompletion' in updates && getInlineCompletionMode(getSettings()) === 'off') {
      service.releaseWarm()
    }
  })
  // Two windows can mint the same id in the same millisecond; the sender keeps them apart.
  ipc.handle(
    INLINE_COMPLETION_CHANNELS.request,
    async (event, raw: unknown): Promise<InlineCompletionResponse> => {
      const request = parseInlineCompletionRequest(raw)
      const response = await service.complete({
        ...request,
        requestId: `${event.sender.id}:${request.requestId}`
      })
      return { ...response, requestId: request.requestId }
    }
  )
  ipc.handle(INLINE_COMPLETION_CHANNELS.cancel, (event, requestId: unknown): void => {
    service.cancel(`${event.sender.id}:${assertString(requestId, 'requestId', MAX_ID_CHARS)}`)
  })
  app.once('will-quit', () => service.dispose())
}

export function parseInlineCompletionRequest(raw: unknown): InlineCompletionRequest {
  if (!isRecord(raw)) {
    throw new Error('inline completion request must be an object')
  }
  const trigger = raw.trigger
  if (trigger !== 'auto' && trigger !== 'manual') {
    throw new Error('inline completion trigger must be auto or manual')
  }
  return {
    requestId: assertString(raw.requestId, 'requestId', MAX_ID_CHARS),
    filePath: assertString(raw.filePath, 'filePath', MAX_PATH_CHARS),
    languageId: assertString(raw.languageId, 'languageId', MAX_ID_CHARS),
    // The renderer caps these; a longer value is a bug or a hostile page, not more context.
    prefix: assertString(raw.prefix, 'prefix', INLINE_COMPLETION_MAX_PREFIX_CHARS, true),
    suffix: assertString(raw.suffix, 'suffix', INLINE_COMPLETION_MAX_SUFFIX_CHARS, true),
    trigger
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assertString(value: unknown, name: string, maxChars: number, allowEmpty = false): string {
  if (typeof value !== 'string' || (!allowEmpty && value.length === 0)) {
    throw new Error(`inline completion ${name} must be a non-empty string`)
  }
  if (value.length > maxChars) {
    throw new Error(`inline completion ${name} exceeds ${maxChars} characters`)
  }
  return value
}
