import React, { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { ImeInput } from '@/lib/text-input/ime/ime-text-field'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import {
  type FileSearchFilterKind,
  readFileSearchFilterHistory,
  recordFileSearchFilterHistory
} from '@/lib/files/search/file-search-filter-history'
import {
  EXPLORER_QUERY_FIELD_CLASS,
  EXPLORER_QUERY_INPUT_CLASS
} from '../panel/explorer-query-field-class'

export type SearchFiltersProps = {
  open: boolean
  regionId?: string
  includePattern: string
  excludePattern: string
  onIncludeChange: (value: string) => void
  onExcludeChange: (value: string) => void
  includeInputRef?: React.RefObject<HTMLInputElement | null>
  excludeInputRef?: React.RefObject<HTMLInputElement | null>
}

type FilterPatternFieldProps = {
  kind: FileSearchFilterKind
  label: string
  placeholder: string
  historyLabel: string
  value: string
  onChange: (value: string) => void
  inputRef?: React.RefObject<HTMLInputElement | null>
}

function FilterPatternField({
  kind,
  label,
  placeholder,
  historyLabel,
  value,
  onChange,
  inputRef
}: FilterPatternFieldProps): React.JSX.Element {
  const t = useTranslate()
  const inputId = useId()
  const [history, setHistory] = useState<string[]>([])

  // Why: a pattern enters the history when the user is done with it (leaving the field, Enter,
  // or the filters closing), not per keystroke, which would store half-typed globs.
  const valueRef = useRef(value)
  useEffect(() => {
    valueRef.current = value
  }, [value])
  useEffect(() => () => recordFileSearchFilterHistory(kind, valueRef.current), [kind])
  const commit = (): void => recordFileSearchFilterHistory(kind, value)

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-2xs text-muted-foreground">
        {label}
      </label>
      <div className={EXPLORER_QUERY_FIELD_CLASS}>
        <ImeInput
          ref={inputRef}
          id={inputId}
          type="text"
          data-file-search-input="true"
          className={EXPLORER_QUERY_INPUT_CLASS}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit()
            }
          }}
          spellCheck={false}
        />
        <DropdownMenu
          onOpenChange={(open) => {
            if (open) {
              setHistory(readFileSearchFilterHistory(kind))
            }
          }}
        >
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="muted-field-icon"
              size="icon-xs"
              className="shrink-0"
              aria-label={historyLabel}
              title={historyLabel}
            >
              <ChevronDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48 max-w-80">
            {history.length === 0 ? (
              <DropdownMenuItem disabled>
                {t('fileSearch.filters.noRecentPatterns', 'No recent patterns')}
              </DropdownMenuItem>
            ) : (
              history.map((pattern) => (
                <DropdownMenuItem
                  key={pattern}
                  onSelect={() => {
                    onChange(pattern)
                    recordFileSearchFilterHistory(kind, pattern)
                  }}
                >
                  <span className="truncate font-mono text-xs">{pattern}</span>
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}

/** Include/exclude inputs in the query field's shell; the query field owns the toggle that opens them. */
export function SearchFilters({
  open,
  regionId,
  includePattern,
  excludePattern,
  onIncludeChange,
  onExcludeChange,
  includeInputRef,
  excludeInputRef
}: SearchFiltersProps): React.JSX.Element {
  const t = useTranslate()
  const activeCount =
    Number(Boolean(includePattern.trim())) + Number(Boolean(excludePattern.trim()))

  return (
    <Collapsible open={open} data-ignore-file-explorer-keys="true">
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {t('fileSearch.filters.active', '{{count}} active', { count: activeCount })}
      </span>
      <CollapsibleContent id={regionId} animation="height">
        <div className="space-y-1.5 pt-1.5">
          <p className="text-2xs text-muted-foreground">
            {t(
              'fileSearch.filters.textOnlyNote',
              'Filters and match options apply to Text results, not Files.'
            )}
          </p>
          <FilterPatternField
            kind="include"
            label={t('auto.components.right.sidebar.SearchFilters.a69ee1bd0e', 'files to include')}
            placeholder={t(
              'auto.components.right.sidebar.SearchFilters.8a77efcbd1',
              'e.g. *.ts, src/**'
            )}
            historyLabel={t('fileSearch.filters.recentInclude', 'Recent include patterns')}
            value={includePattern}
            onChange={onIncludeChange}
            inputRef={includeInputRef}
          />
          <FilterPatternField
            kind="exclude"
            label={t('auto.components.right.sidebar.SearchFilters.0a6412a895', 'files to exclude')}
            placeholder={t(
              'auto.components.right.sidebar.SearchFilters.01e4671ccf',
              'e.g. *.min.js, dist/**'
            )}
            historyLabel={t('fileSearch.filters.recentExclude', 'Recent exclude patterns')}
            value={excludePattern}
            onChange={onExcludeChange}
            inputRef={excludeInputRef}
          />
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
