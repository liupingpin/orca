import { createNonSecureContextUuid as createBrowserUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type {
  SearchFileResult,
  SearchOptions,
  SearchResult
} from '../../../../../shared/file-search/code-search-types'

export type SearchProgressHandler = (files: SearchFileResult[]) => void

// Each preload subscription adds an ipcRenderer listener; concurrent searches share one instead.
const searchProgressByStreamId = new Map<string, SearchProgressHandler>()
let unsubscribeSearchProgress: (() => void) | null = null

function subscribeSearchProgress(streamId: string, onProgress: SearchProgressHandler): () => void {
  searchProgressByStreamId.set(streamId, onProgress)
  if (!unsubscribeSearchProgress) {
    unsubscribeSearchProgress = window.api.fs.onSearchProgress((event) => {
      searchProgressByStreamId.get(event.streamId)?.(event.files)
    })
  }
  return () => {
    searchProgressByStreamId.delete(streamId)
    if (searchProgressByStreamId.size === 0 && unsubscribeSearchProgress) {
      const unsubscribe = unsubscribeSearchProgress
      unsubscribeSearchProgress = null
      unsubscribe()
    }
  }
}

/** Runs a local `fs:search` whose completed files arrive through `onProgress` before it resolves. */
export async function searchLocalFilesWithProgress(
  request: SearchOptions & { connectionId?: string; requestToken?: string },
  onProgress: SearchProgressHandler
): Promise<SearchResult> {
  const streamId = createBrowserUuid()
  const releaseProgress = subscribeSearchProgress(streamId, onProgress)
  try {
    return await window.api.fs.search({ ...request, streamId })
  } finally {
    releaseProgress()
  }
}
