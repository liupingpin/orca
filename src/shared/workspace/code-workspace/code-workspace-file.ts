/**
 * What Orca reads from a VS Code `.code-workspace`: only its `files.exclude`
 * and `search.exclude` settings. Folders, other settings, tasks and
 * extensions are ignored.
 */
import { parse as parseJsonc, type ParseError } from 'jsonc-parser'
import {
  isWindowsAbsolutePathLike,
  resolveRuntimePath
} from '../../file-access/cross-platform-path'
import { takeExcludeEntriesWithinBudget } from '../excluded-paths/workspace-excluded-paths'
import { vsCodeExcludeKeyToEntries } from '../excluded-paths/workspace-exclude-vscode-keys'

/** A workspace file is a few KB; anything this large is not one, and the read stays bounded. */
export const MAX_CODE_WORKSPACE_FILE_BYTES = 256 * 1024

export type CodeWorkspaceContent = {
  /** Exclude-list entries applied by every surface, the file tree included. */
  filesExclude: string[]
  /** Entries only search and Quick Open apply. */
  searchExclude: string[]
  /** Syntax errors were found; like VS Code, whatever still parsed is used. */
  malformed: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseExcludeSetting(raw: unknown): string[] {
  if (!isRecord(raw)) {
    return []
  }
  // `false` only turns off an inherited default, and a `{ when }` condition needs a sibling
  // listing per match, so neither excludes anything here.
  return Object.entries(raw).flatMap(([key, value]) =>
    value === true ? vsCodeExcludeKeyToEntries(key) : []
  )
}

export function parseCodeWorkspace(text: string): CodeWorkspaceContent {
  const errors: ParseError[] = []
  const parsed: unknown = parseJsonc(text, errors, { allowTrailingComma: true })
  const root = isRecord(parsed) ? parsed : {}
  const settings = isRecord(root.settings) ? root.settings : {}
  const filesExclude = parseExcludeSetting(settings['files.exclude'])
  const searchExclude = parseExcludeSetting(settings['search.exclude'])
  // Both fold into the same search field, so they share one list's budget, files.exclude first.
  const kept = new Set(takeExcludeEntriesWithinBudget([...filesExclude, ...searchExclude]))
  const keptFiles = [...new Set(filesExclude.filter((entry) => kept.has(entry)))]
  const inFiles = new Set(keptFiles)
  return {
    filesExclude: keptFiles,
    searchExclude: [
      ...new Set(searchExclude.filter((entry) => kept.has(entry) && !inFiles.has(entry)))
    ],
    malformed: errors.length > 0 || !isRecord(parsed)
  }
}

/** The bound file's absolute path, in the workspace root's separator style. */
export function getCodeWorkspaceFilePath(rootPath: string, binding: string): string {
  const filePath = resolveRuntimePath(rootPath, binding)
  return isWindowsAbsolutePathLike(rootPath) && rootPath.includes('\\')
    ? filePath.replace(/\//g, '\\')
    : filePath
}
