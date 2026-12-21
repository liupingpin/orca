import { ipcRenderer } from 'electron'
import type {
  SearchProgressEvent,
  SearchResult
} from '../../../shared/file-search/code-search-types'
import type { PreloadApi } from '../../api-types'

export const fsSearchApi = {
  cancelSearch: (args: { requestToken: string }): Promise<void> =>
    ipcRenderer.invoke('fs:cancelSearch', args),
  search: (args: {
    requestToken?: string
    query: string
    rootPath: string
    caseSensitive?: boolean
    wholeWord?: boolean
    useRegex?: boolean
    includePattern?: string
    excludePattern?: string
    maxResults?: number
    searchLane?: 'sidebar' | 'navigation' | 'quick-open'
    connectionId?: string
    streamId?: string
  }): Promise<SearchResult> => ipcRenderer.invoke('fs:search', args),
  onSearchProgress: (callback: (event: SearchProgressEvent) => void): (() => void) => {
    const listener = (_: Electron.IpcRendererEvent, event: SearchProgressEvent) => callback(event)
    ipcRenderer.on('fs:searchProgress', listener)
    return () => ipcRenderer.removeListener('fs:searchProgress', listener)
  }
} satisfies Pick<PreloadApi['fs'], 'cancelSearch' | 'search' | 'onSearchProgress'>
