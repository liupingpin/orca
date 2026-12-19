import type * as Monaco from 'monaco-editor'
import type { InlineCompletionMode } from '../../../../../../shared/editor/inline-completion/inline-completion-types'
import {
  extractInlineCompletionContext,
  shouldRequestInlineCompletion
} from './inline-completion-trigger'

export type InlineCompletionModelEntry = {
  /** Read per request: a rename keeps the model but changes what the prompt should say. */
  getFilePath: () => string
  languageId: string
  getMode: () => InlineCompletionMode
  /** True while this editor's Vim is in a command mode. */
  isVimCommandMode: () => boolean
}

/** Quiet time after the last keystroke before a request is sent, on top of Monaco's own debounce. */
export const INLINE_COMPLETION_AUTO_DELAY_MS = 250

const EMPTY: Monaco.languages.InlineCompletions = { items: [] }

// One provider for every language; models opt in by registering here, so a Monaco
// instance that is read-only, a code excerpt, or a diff pane never triggers a call.
const registeredModels = new Map<string, InlineCompletionModelEntry>()
let providerDisposable: Monaco.IDisposable | null = null
let requestCounter = 0

export function registerInlineCompletionModel(
  monaco: typeof Monaco,
  model: Monaco.editor.ITextModel,
  entry: InlineCompletionModelEntry
): () => void {
  const key = model.uri.toString()
  registeredModels.set(key, entry)
  ensureProvider(monaco)
  return () => {
    if (registeredModels.get(key) === entry) {
      registeredModels.delete(key)
    }
  }
}

function ensureProvider(monaco: typeof Monaco): void {
  if (providerDisposable) {
    return
  }
  providerDisposable = monaco.languages.registerInlineCompletionsProvider('*', {
    provideInlineCompletions: (model, position, context, token) =>
      provideInlineCompletions(monaco, model, position, context, token),
    disposeInlineCompletions: () => {}
  })
}

async function provideInlineCompletions(
  monaco: typeof Monaco,
  model: Monaco.editor.ITextModel,
  position: Monaco.Position,
  context: Monaco.languages.InlineCompletionContext,
  token: Monaco.CancellationToken
): Promise<Monaco.languages.InlineCompletions> {
  const entry = registeredModels.get(model.uri.toString())
  // The paired web client has no local claude, so its preload carries no completion API.
  const api = window.api?.inlineCompletion
  if (!entry || !api) {
    return EMPTY
  }
  const explicit = context.triggerKind === monaco.languages.InlineCompletionTriggerKind.Explicit
  const requested = shouldRequestInlineCompletion({
    mode: entry.getMode(),
    explicit,
    vimCommandMode: entry.isVimCommandMode(),
    modelLength: model.getValueLength(),
    line: () => {
      const line = model.getLineContent(position.lineNumber)
      return {
        lineBeforeCursor: line.slice(0, position.column - 1),
        lineAfterCursor: line.slice(position.column - 1),
        previousLine: position.lineNumber > 1 ? model.getLineContent(position.lineNumber - 1) : null
      }
    }
  })
  if (!requested) {
    return EMPTY
  }
  if (!explicit) {
    await delay(INLINE_COMPLETION_AUTO_DELAY_MS, token)
    if (token.isCancellationRequested) {
      return EMPTY
    }
  }
  const { prefix, suffix } = extractInlineCompletionContext(model, position)
  requestCounter += 1
  const requestId = `${Date.now().toString(36)}-${requestCounter}`
  const cancellation = token.onCancellationRequested(() => {
    void api.cancel(requestId).catch(() => {})
  })
  try {
    const response = await api.request({
      requestId,
      filePath: entry.getFilePath(),
      languageId: entry.languageId,
      prefix,
      suffix,
      trigger: explicit ? 'manual' : 'auto'
    })
    if (token.isCancellationRequested || !response.text) {
      return EMPTY
    }
    return {
      items: [
        {
          insertText: response.text,
          range: new monaco.Range(
            position.lineNumber,
            position.column,
            position.lineNumber,
            position.column
          )
        }
      ],
      enableForwardStability: true
    }
  } catch {
    // A failed completion is silence, never a toast: the user is mid-keystroke.
    return EMPTY
  } finally {
    cancellation.dispose()
  }
}

function delay(ms: number, token: Monaco.CancellationToken): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      listener.dispose()
      resolve()
    }, ms)
    const listener = token.onCancellationRequested(() => {
      clearTimeout(timer)
      listener.dispose()
      resolve()
    })
  })
}
