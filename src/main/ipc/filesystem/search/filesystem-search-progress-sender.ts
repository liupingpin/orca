import type {
  SearchFileResult,
  SearchProgressEvent
} from '../../../../shared/file-search/code-search-types'

type SearchProgressTarget = {
  send: (channel: 'fs:searchProgress', event: SearchProgressEvent) => void
  isDestroyed: () => boolean
}

/** Only local searches that name a stream get progress; SSH and other callers keep the one-shot reply. */
export function createSearchProgressSender(
  target: SearchProgressTarget,
  streamId: unknown,
  connectionId: string | undefined
): ((files: SearchFileResult[]) => void) | undefined {
  if (typeof streamId !== 'string' || streamId.length === 0 || connectionId) {
    return undefined
  }
  return (files) => {
    if (target.isDestroyed()) {
      return
    }
    target.send('fs:searchProgress', { streamId, files })
  }
}
