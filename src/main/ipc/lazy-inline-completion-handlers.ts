import type { InlineCompletionLaunchDeps } from '../inline-completion/claude-completion-launch'
import { INLINE_COMPLETION_CHANNELS } from '../../shared/editor/inline-completion/inline-completion-types'
import type { InlineCompletionSettingsSource } from './inline-completion'
import { registerLazyIpcHandleGroup } from './lazy-ipc-handle-group'

/** Off by default, so the Claude launch modules load on the first completion, not at startup. */
export function registerLazyInlineCompletionHandlers(
  store: InlineCompletionSettingsSource,
  agentEnv: InlineCompletionLaunchDeps['agentEnv']
): void {
  registerLazyIpcHandleGroup(Object.values(INLINE_COMPLETION_CHANNELS), async (ipc) => {
    const { registerInlineCompletionHandlers } = await import('./inline-completion')
    registerInlineCompletionHandlers(store, agentEnv, ipc)
  })
}
