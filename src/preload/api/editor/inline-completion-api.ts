import type {
  InlineCompletionRequest,
  InlineCompletionResponse
} from '../../../shared/editor/inline-completion/inline-completion-types'

export type InlineCompletionApi = {
  request: (request: InlineCompletionRequest) => Promise<InlineCompletionResponse>
  cancel: (requestId: string) => Promise<void>
}
