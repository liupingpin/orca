import { getRuntimeTargetForFileOwner } from '@/lib/files/access/file-owner-runtime-target'
import { getConnectionIdForFile } from '@/lib/workspace/ownership/connection-context'
import { isMissingRuntimePathError } from '@/runtime/files/metadata/runtime-file-metadata-client'
import { readRuntimeDirectory } from '@/runtime/files/reads/runtime-directory-read'
import { readRuntimeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import {
  listRuntimeFiles,
  searchRuntimeFilePaths
} from '@/runtime/files/search/runtime-file-search-client'
import { useAppStore } from '@/store/index'
import type { CodeWorkspaceSnapshot } from '@/store/slices/code-workspace/code-workspace-slice'
import {
  CODE_WORKSPACE_FILE_EXTENSION,
  normalizeCodeWorkspaceFileBinding
} from '../../../../shared/workspace/code-workspace/code-workspace-binding'
import {
  getCodeWorkspaceFilePath,
  MAX_CODE_WORKSPACE_FILE_BYTES,
  parseCodeWorkspace
} from '../../../../shared/workspace/code-workspace/code-workspace-file'

export type CodeWorkspaceFileContext = RuntimeFileOperationArgs & {
  worktreeId: string
  worktreePath: string
}

/** The host that owns a workspace root; null while it is unknown (a hydrating SSH owner). */
export function resolveCodeWorkspaceFileContext(
  worktreeId: string,
  rootPath: string
): CodeWorkspaceFileContext | null {
  const target = getRuntimeTargetForFileOwner(useAppStore.getState(), worktreeId, undefined)
  const connectionId = getConnectionIdForFile(worktreeId, rootPath)
  if (!target || (target.kind === 'local' && connectionId === undefined)) {
    return null
  }
  return { target, worktreeId, worktreePath: rootPath, connectionId: connectionId ?? undefined }
}

/** Reads and parses this workspace's copy of the bound file, on whichever host owns it. */
export async function readCodeWorkspaceSnapshot(
  context: CodeWorkspaceFileContext,
  binding: string
): Promise<CodeWorkspaceSnapshot> {
  try {
    const file = await readRuntimeFileContent({
      ...context,
      filePath: getCodeWorkspaceFilePath(context.worktreePath, binding),
      relativePath: binding
    })
    if (file.isBinary || file.content.length > MAX_CODE_WORKSPACE_FILE_BYTES) {
      return { binding, status: 'unreadable', content: null }
    }
    return { binding, status: 'loaded', content: parseCodeWorkspace(file.content) }
  } catch (error) {
    return {
      binding,
      status: isMissingRuntimePathError(error) ? 'missing' : 'unreadable',
      content: null
    }
  }
}

/** The `.code-workspace` files directly in a workspace root. */
export async function listCodeWorkspaceCandidates(
  context: CodeWorkspaceFileContext
): Promise<string[]> {
  const entries = await readRuntimeDirectory(context, context.worktreePath)
  return (
    entries
      // A name the binding would rewrite (e.g. a leading space) would bind a different, missing file.
      .filter(
        (entry) =>
          !entry.isDirectory && normalizeCodeWorkspaceFileBinding(entry.name) === entry.name
      )
      .map((entry) => entry.name)
      .sort((left, right) => left.localeCompare(right))
  )
}

export const MAX_LISTED_CODE_WORKSPACE_FILES = 20
// Remote hosts rank paths fuzzily, so ask for more than is listed and keep the real matches.
const CODE_WORKSPACE_SEARCH_LIMIT = 64

/** `incomplete`: the search stopped at its limit or failed, so files may be missing. */
export type CodeWorkspaceFileSearch = { files: string[]; incomplete: boolean }

/** The `.code-workspace` files below a workspace root; best effort on SSH and paired hosts. */
export async function findCodeWorkspaceFiles(
  context: CodeWorkspaceFileContext,
  options: { excludePaths: readonly string[]; requestToken: string; signal: AbortSignal }
): Promise<CodeWorkspaceFileSearch> {
  const excludePaths = options.excludePaths.length > 0 ? [...options.excludePaths] : undefined
  try {
    const searched =
      context.target.kind === 'local' && !context.connectionId
        ? await listRuntimeFiles(context, {
            rootPath: context.worktreePath,
            nameFilter: CODE_WORKSPACE_FILE_EXTENSION,
            maxResults: CODE_WORKSPACE_SEARCH_LIMIT,
            excludePaths,
            requestToken: options.requestToken,
            signal: options.signal
          }).then((files) => ({ files, truncated: files.length >= CODE_WORKSPACE_SEARCH_LIMIT }))
        : await searchRuntimeFilePaths(context, {
            query: CODE_WORKSPACE_FILE_EXTENSION,
            limit: CODE_WORKSPACE_SEARCH_LIMIT,
            excludePaths,
            requestToken: options.requestToken,
            signal: options.signal
          })
    const files = searched.files.flatMap((path) => normalizeCodeWorkspaceFileBinding(path) ?? [])
    return { files, incomplete: searched.truncated }
  } catch {
    return { files: [], incomplete: true }
  }
}

/** What settings lists: root files and search results, shallowest first, capped. */
export function listCodeWorkspaceChoices(
  atRoot: readonly string[],
  searched: CodeWorkspaceFileSearch | null
): CodeWorkspaceFileSearch {
  const depth = (path: string): number => path.split('/').length
  const files = [...new Set([...atRoot, ...(searched?.files ?? [])])].sort(
    (left, right) => depth(left) - depth(right) || left.localeCompare(right)
  )
  return {
    files: files.slice(0, MAX_LISTED_CODE_WORKSPACE_FILES),
    incomplete: files.length > MAX_LISTED_CODE_WORKSPACE_FILES || Boolean(searched?.incomplete)
  }
}
