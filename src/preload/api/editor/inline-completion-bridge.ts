import { ipcRenderer } from 'electron'
import {
  INLINE_COMPLETION_CHANNELS,
  type InlineCompletionRequest,
  type InlineCompletionResponse
} from '../../../shared/editor/inline-completion/inline-completion-types'
import type { InlineCompletionApi } from './inline-completion-api'

export const inlineCompletionApi: InlineCompletionApi = {
  request: (request: InlineCompletionRequest): Promise<InlineCompletionResponse> =>
    ipcRenderer.invoke(INLINE_COMPLETION_CHANNELS.request, request),
  cancel: (requestId: string): Promise<void> =>
    ipcRenderer.invoke(INLINE_COMPLETION_CHANNELS.cancel, requestId)
}
