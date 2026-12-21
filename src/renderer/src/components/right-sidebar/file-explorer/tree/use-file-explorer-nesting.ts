import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  compileFileNestingPatterns,
  normalizeFileNestingPatterns,
  type CompiledFileNestingRule
} from '../../../../../../shared/file-listing/file-nesting-patterns'

export type FileExplorerNestingOptions = {
  rules: readonly CompiledFileNestingRule[]
  expandedParents: ReadonlySet<string>
}

const EMPTY_NEST_PARENTS: ReadonlySet<string> = new Set()

/** File-nesting options for the active worktree; null when nesting is off or has no rules. */
export function useFileExplorerNesting(
  activeWorktreeId: string | null
): FileExplorerNestingOptions | null {
  const enabled = useAppStoreKey('settings', (settings) => settings?.fileNestingEnabled !== false)
  const patterns = useAppStoreKey('settings', (settings) => settings?.fileNestingPatterns)
  const expandedParents = useAppStoreKey('expandedNestParents', (byWorktree) =>
    activeWorktreeId ? byWorktree[activeWorktreeId] : undefined
  )
  const rules = useMemo(() => {
    if (!enabled) {
      return null
    }
    const compiled = compileFileNestingPatterns(normalizeFileNestingPatterns(patterns))
    return compiled.length > 0 ? compiled : null
  }, [enabled, patterns])
  return useMemo(
    () => (rules ? { rules, expandedParents: expandedParents ?? EMPTY_NEST_PARENTS } : null),
    [expandedParents, rules]
  )
}
