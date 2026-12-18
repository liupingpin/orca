import React from 'react'
import { TextSearch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CommandGroup, CommandItem } from '@/components/ui/command'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { FileTypeIcon } from '@/components/icons/FileTypeIcon'
import { splitTrailingSegment } from '@/components/file-actions/file-path-cursor-tooltip'
import {
  getSearchMatchPreviewParts,
  type SearchMatchPreviewLimits
} from '@/components/right-sidebar/file-explorer/content-search/search-match-preview'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type {
  SearchFileResult,
  SearchMatch,
  SearchResult
} from '../../../../../shared/file-search/code-search-types'
import {
  QUICK_OPEN_TEXT_SEARCH_MAX_RESULTS,
  type QuickOpenTextSearchState
} from './quick-open-text-search'

// Why: the dialog row has room for more leading context than the sidebar's.
const MATCH_PREVIEW_LIMITS: SearchMatchPreviewLimits = {
  fullPrefixMaxChars: 80,
  contextMaxChars: 40
}

export function quickOpenTextMatchValue(file: SearchFileResult, match: SearchMatch): string {
  return `${file.filePath}\u0000${match.line}:${match.column}`
}

/** Keeps the highlighted match while it is still listed, else highlights the first one. */
export function pickQuickOpenTextSelection(
  result: SearchResult | null,
  selectedValue: string
): string {
  let first = ''
  for (const file of result?.files ?? []) {
    for (const match of file.matches) {
      const value = quickOpenTextMatchValue(file, match)
      if (value === selectedValue) {
        return value
      }
      first ||= value
    }
  }
  return first
}

/** Screen-reader count for the `%` mode, announced once a search settles. */
export function getQuickOpenTextSearchAnnouncement(
  t: Translate,
  search: QuickOpenTextSearchState
): string {
  return search.result && !search.loading
    ? t('quickOpen.textSearchMatchesFound', '{{count}} matches found', {
        count: search.result.totalMatches,
        defaultValue_one: '{{count}} match found'
      })
    : ''
}

function StatusMessage({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <div className="py-6 text-center text-sm text-muted-foreground">{children}</div>
}

function FileHeader({
  file,
  onOpenFile
}: {
  file: SearchFileResult
  onOpenFile: (file: SearchFileResult) => void
}): React.JSX.Element {
  const { directory, filename } = splitTrailingSegment(file.relativePath)
  return (
    <button
      type="button"
      className="flex w-full min-w-0 items-center gap-2 rounded-sm px-1 text-left hover:bg-accent"
      // Why: keep focus in the input so arrow keys still drive the match list.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onOpenFile(file)}
    >
      <FileTypeIcon
        filePath={file.relativePath}
        className="size-3.5 shrink-0 text-muted-foreground"
      />
      <span className="min-w-0 max-w-full shrink-0 truncate text-foreground">{filename}</span>
      {directory ? (
        <span className="min-w-0 truncate font-normal text-muted-foreground">{directory}</span>
      ) : null}
    </button>
  )
}

function MatchRow({ match }: { match: SearchMatch }): React.JSX.Element {
  const parts = getSearchMatchPreviewParts(match, MATCH_PREVIEW_LIMITS)
  return (
    <span className="flex w-full min-w-0 items-baseline whitespace-pre py-0.5 pr-3 pl-9 text-foreground">
      <span className="shrink-0 text-muted-foreground">{parts.before}</span>
      {parts.match ? (
        <span className="shrink-0 rounded-[2px] bg-annotation-highlight/30">{parts.match}</span>
      ) : null}
      {/* Why: not `truncate` — its `white-space: nowrap` drops the space right after the match. */}
      <span className="min-w-0 overflow-hidden text-ellipsis text-muted-foreground">
        {parts.after}
      </span>
    </span>
  )
}

/** Hands the `%` query to the sidebar Search view, which has the full option set. */
export function QuickOpenOpenInSearchViewButton({
  disabled,
  onClick
}: {
  disabled: boolean
  onClick: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('quickOpen.openInSearchView', 'Open in Search View')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          disabled={disabled}
          aria-label={label}
          onClick={onClick}
        >
          <TextSearch className="size-3.5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

/** Quick Open's `%` mode: matches grouped under their file, each opening at its line. */
export function QuickOpenTextSearchResults({
  textQuery,
  search,
  onOpenMatch,
  onOpenFile
}: {
  textQuery: string
  search: QuickOpenTextSearchState
  onOpenMatch: (file: SearchFileResult, match: SearchMatch) => void
  onOpenFile: (file: SearchFileResult) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (!textQuery.trim()) {
    return (
      <StatusMessage>
        {t('quickOpen.textSearchPrompt', 'Type after % to search file contents.')}
      </StatusMessage>
    )
  }
  if (search.error) {
    return (
      <div className="px-4 py-6 text-center text-sm whitespace-pre-wrap text-muted-foreground">
        {search.error}
      </div>
    )
  }
  const files = search.result?.files ?? []
  if (files.length === 0) {
    return (
      <StatusMessage>
        {search.loading
          ? t('quickOpen.textSearchSearching', 'Searching...')
          : t('quickOpen.textSearchNoResults', 'No matching text.')}
      </StatusMessage>
    )
  }
  return (
    <>
      {files.map((file) => (
        <CommandGroup
          key={file.filePath}
          heading={<FileHeader file={file} onOpenFile={onOpenFile} />}
        >
          {file.matches.map((match) => (
            <CommandItem
              key={`${match.line}:${match.column}`}
              value={quickOpenTextMatchValue(file, match)}
              onSelect={() => onOpenMatch(file, match)}
              // Why: CommandDialog's descendant rule otherwise adds 24px of vertical padding.
              className="min-w-0 !p-0"
            >
              <MatchRow match={match} />
            </CommandItem>
          ))}
        </CommandGroup>
      ))}
      {search.result?.truncated ? (
        <div className="px-3 py-2 text-center text-xs text-muted-foreground">
          {t(
            'quickOpen.textSearchTruncated',
            'Showing the first {{count}} matches. Refine your search, or open it in the Search view.',
            { count: QUICK_OPEN_TEXT_SEARCH_MAX_RESULTS }
          )}
        </div>
      ) : null}
    </>
  )
}
