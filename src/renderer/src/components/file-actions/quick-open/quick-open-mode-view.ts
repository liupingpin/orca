import type { Translate } from '@/i18n/use-translate'
import type { WorkspaceSymbolHit } from '@/lib/editor/navigation/workspace-symbol-resolver'
import type { QuickOpenTextSearchState } from './quick-open-text-search'
import { workspaceSymbolItemValue } from './QuickOpenWorkspaceSymbolsList'
import {
  getQuickOpenTextSearchAnnouncement,
  pickQuickOpenTextSelection
} from './QuickOpenTextSearchResults'

/** What Quick Open shows in its current mode: `%` text matches, `#` symbols, or ranked files. */
export type QuickOpenModeView = {
  isTextSearch: boolean
  isSymbolMode: boolean
  textSearch: QuickOpenTextSearchState
  symbolQuery: string
  workspaceSymbols: { symbols: WorkspaceSymbolHit[]; loading: boolean }
  deferredQuery: string
  filtered: readonly { path: string }[]
}

/** The cmdk value to highlight: keeps the selection while it is still listed, else the mode's first row. */
export function pickQuickOpenCommandValue(view: QuickOpenModeView, selectedPath: string): string {
  const { isTextSearch, isSymbolMode, textSearch, workspaceSymbols, filtered } = view
  return isTextSearch
    ? pickQuickOpenTextSelection(textSearch.result, selectedPath)
    : isSymbolMode
      ? workspaceSymbols.symbols.some((s) => workspaceSymbolItemValue(s) === selectedPath)
        ? selectedPath
        : workspaceSymbols.symbols[0]
          ? workspaceSymbolItemValue(workspaceSymbols.symbols[0])
          : ''
      : filtered.some((item) => item.path === selectedPath)
        ? selectedPath
        : (filtered[0]?.path ?? '')
}

/** Result count announced to assistive technology for the current mode. */
export function getQuickOpenModeAnnouncement(t: Translate, view: QuickOpenModeView): string {
  const { isTextSearch, isSymbolMode, textSearch, symbolQuery, workspaceSymbols } = view
  return isTextSearch
    ? getQuickOpenTextSearchAnnouncement(t, textSearch)
    : isSymbolMode
      ? symbolQuery.trim().length >= 2 && !workspaceSymbols.loading
        ? `${workspaceSymbols.symbols.length}`
        : ''
      : view.deferredQuery.trim()
        ? t('auto.components.QuickOpen.filesFound', '{{count}} files found', {
            count: view.filtered.length,
            defaultValue_one: '{{count}} file found'
          })
        : ''
}
