import { useTranslate } from '@/i18n/use-translate'

/** The accept links scroll away with their blocks; this pill says they exist and counts what is left. */
export function MonacoConflictSummaryPill({ count }: { count: number }): React.JSX.Element | null {
  const t = useTranslate()
  if (count <= 0) {
    return null
  }
  return (
    <div className="pointer-events-none absolute top-2 left-1/2 z-10 -translate-x-1/2 rounded-full border border-status-warning-border bg-background/90 px-3 py-1 text-xs text-status-warning-text shadow-sm">
      {count === 1
        ? t(
            'editor.conflict.summarySingular',
            '1 conflict — use the links above each block to pick a side'
          )
        : t(
            'editor.conflict.summaryPlural',
            '{{count}} conflicts — use the links above each block to pick a side',
            { count }
          )}
    </div>
  )
}
