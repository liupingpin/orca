import { getConnectionIdForFile } from '@/lib/workspace/ownership/connection-context'
import { requireRuntimeTargetForFileOwner } from '@/lib/files/access/file-owner-runtime-target'
import { getRuntimeGitDiff } from '@/runtime/source-control/git/runtime-git-diff-client'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useRepoMap } from '@/store/repos/use-repository-catalog'
import { firstOpenFileById } from '@/store/slices/editor/tabs/workspace-editor-files'
import { useWorktreeById } from '@/store/workspaces/selection/use-selected-worktree'
import type { editor } from 'monaco-editor'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { GitDiffEncodingOptions } from '../../../../../shared/git/diff/git-diff-encoding'
import { isGitRepoKind } from '../../../../../shared/repository/repo-kind'
import { getRepoIdFromWorktreeId } from '../../../../../shared/worktree/id'
import { buildGitGutterDecorations } from './git-gutter-decorations'
import { computeGitGutterHunks, splitGitGutterLines } from './git-gutter-line-diff'
import { computeGitGutterBaselineToken, isGitGutterEligible } from './git-gutter-refresh-rules'

// Why: a keystroke must not schedule a git read; one diff after the user pauses is enough.
export const GIT_GUTTER_DEBOUNCE_MS = 200
// Why: `content` changes on every keystroke, so a pure trailing debounce never fires while edits
// keep arriving — a typist above ~6 chars/s, or an agent streaming a file, freezes the gutter for
// the whole burst. Cap the wait since the last paint so the marks keep moving.
export const GIT_GUTTER_MAX_WAIT_MS = 500

// Why: the editor decodes every text file as UTF-8 (readLocalFileContent), but a git diff read
// without options guesses legacy encodings. A GBK file's HEAD blob would then decode as GBK while
// the buffer holds UTF-8 replacement characters, and every line would paint as modified. Decode
// the baseline exactly as the buffer was decoded instead of following the diff-view settings.
const BASELINE_ENCODING: GitDiffEncodingOptions = { guessFileEncoding: false }

type UseEditorGitGutterArgs = {
  editorInstance: editor.IStandaloneCodeEditor | null
  fileId: string
  content: string
}

/**
 * Worktree root for a file. Prefer the store's own worktree path; the length slice is only a
 * fallback for worktrees the store has not indexed. It is separator-agnostic because it counts
 * characters rather than splitting, and it yields '' — no gutter — for a file that is not under
 * the worktree at all (external SSH paths, where relativePath is the absolute path).
 */
function resolveWorktreeRoot(
  worktreePath: string | undefined,
  filePath: string,
  relativePath: string
): string {
  if (worktreePath) {
    return worktreePath
  }
  const rootLength = filePath.length - relativePath.length - 1
  if (!relativePath || rootLength <= 0 || !filePath.endsWith(relativePath)) {
    return ''
  }
  return filePath.slice(0, rootLength)
}

export function useEditorGitGutter({
  editorInstance,
  fileId,
  content
}: UseEditorGitGutterArgs): void {
  const gutterSettingEnabled = useAppStoreKey(
    'settings',
    (settings) => settings?.editorGitGutter !== false
  )
  const file = useAppStoreKey('openFiles', (openFiles) =>
    openFiles ? firstOpenFileById(openFiles, fileId) : undefined
  )
  const worktreeId = file?.worktreeId ?? ''
  const relativePath = file?.relativePath ?? ''
  const filePath = file?.filePath ?? ''
  const runtimeEnvironmentId = file?.runtimeEnvironmentId ?? undefined
  const statusEntries = useAppStoreKey('gitStatusByWorktree', (byWorktree) =>
    worktreeId ? byWorktree[worktreeId] : undefined
  )
  const headSha = useAppStoreKey('gitStatusHeadByWorktree', (byWorktree) =>
    worktreeId ? byWorktree[worktreeId] : undefined
  )

  // Why: resolve the repo of the FILE's worktree, not the active one — a background tab may sit in
  // a different workspace. An empty status array does not imply a git repo (git/status.ts returns
  // `{ entries: [] }` for a plain directory), so the repo kind is the only safe gate; guessing
  // would cost a doomed git round trip per open and per debounce tick over SSH. The plain repo map
  // is deliberate: useRepoById is scoped to the active workspace's execution host and returns null
  // on a mismatch, which would disable the gutter for a reason irrelevant to `kind`.
  const worktree = useWorktreeById(worktreeId || null)
  const repoMap = useRepoMap()
  const repoId = worktree?.repoId ?? (worktreeId ? getRepoIdFromWorktreeId(worktreeId) : null)
  const repo = repoId ? repoMap.get(repoId) : undefined
  const worktreeRoot = resolveWorktreeRoot(worktree?.path, filePath, relativePath)

  const eligible =
    !!file &&
    !!worktreeRoot &&
    isGitGutterEligible({
      enabled: gutterSettingEnabled,
      mode: file.mode,
      relativePath,
      statusEntries,
      isGitBackedWorktree: !!repo && isGitRepoKind(repo)
    })

  const baselineToken = useMemo(
    () => computeGitGutterBaselineToken({ worktreeId, relativePath, headSha, statusEntries }),
    [headSha, relativePath, statusEntries, worktreeId]
  )

  // Why: MonacoEditor is keyed by path, not tab id, so one hook instance can outlive the file it
  // was mounted for — a retained baseline would diff the next file against the wrong HEAD blob.
  // Reset during render rather than in an effect, so a stale baseline never paints for a frame.
  const baselineOwner = JSON.stringify([eligible, fileId, relativePath, worktreeId])
  const [loadedBaseline, setLoadedBaseline] = useState<{ owner: string; text: string | null }>(
    () => ({ owner: baselineOwner, text: null })
  )
  if (loadedBaseline.owner !== baselineOwner) {
    setLoadedBaseline({ owner: baselineOwner, text: null })
  }
  const baseline = loadedBaseline.owner === baselineOwner ? loadedBaseline.text : null
  const collectionRef = useRef<editor.IEditorDecorationsCollection | null>(null)
  const generationRef = useRef(0)
  const lastPaintAtRef = useRef(0)
  const paintedBaselineRef = useRef<readonly string[] | null>(null)

  // Why: only baseline identity is in the deps, so typing never reaches this effect.
  useEffect(() => {
    generationRef.current += 1
    const generation = generationRef.current
    if (eligible) {
      const context = {
        // Why: both reads are deliberately non-reactive and stay out of the deps. They pick the
        // host that owns this file, which only changes with the identity already in the deps;
        // subscribing would refetch the blob on every unrelated settings or connection write.
        target: requireRuntimeTargetForFileOwner(
          useAppStore.getState(),
          worktreeId,
          runtimeEnvironmentId
        ),
        worktreeId,
        worktreePath: worktreeRoot,
        connectionId: getConnectionIdForFile(worktreeId, filePath) ?? undefined
      }
      void getRuntimeGitDiff(
        context,
        { filePath: relativePath, staged: false, compareAgainstHead: true },
        { encoding: BASELINE_ENCODING }
      )
        .then((result) =>
          // Why: binary blobs AND over-limit diffs both come back with empty content. Accepting ''
          // as a baseline would diff the whole file against nothing and paint it all green. Test
          // `limited !== true`, not presence: the field has a legitimate `{ limited: false }`
          // variant.
          result.kind === 'text' && result.largeDiffRenderLimit?.limited !== true
            ? result.originalContent
            : null
        )
        .then((nextBaseline) => {
          if (generationRef.current === generation) {
            setLoadedBaseline({ owner: baselineOwner, text: nextBaseline })
          }
        })
        .catch(() => {
          // Why: the gutter is ambient. A disconnected SSH host drops the marks, never toasts.
          if (generationRef.current === generation) {
            setLoadedBaseline({ owner: baselineOwner, text: null })
          }
        })
    }
    // Why: a late reply from a superseded request must not overwrite a newer baseline.
    return () => {
      generationRef.current += 1
    }
  }, [
    baselineOwner,
    baselineToken,
    eligible,
    filePath,
    relativePath,
    runtimeEnvironmentId,
    worktreeId,
    worktreeRoot
  ])

  // Why: paints are frequent and the baseline changes rarely, so split it once per baseline.
  const baselineLines = useMemo(
    () => (baseline === null ? null : splitGitGutterLines(baseline)),
    [baseline]
  )

  // Why: a collection is bound to the editor that created it, and set() silently no-ops once that
  // editor is disposed, so never carry one across a swap.
  useEffect(() => {
    collectionRef.current?.clear()
    collectionRef.current = null
  }, [editorInstance])

  // Repaint from the cached baseline. This is the only path typing takes.
  useEffect(() => {
    if (!editorInstance) {
      return
    }
    // Why: a null baseline while the FIRST one loads must render nothing, but it must not clear —
    // during a refetch the previous baseline is still held, so the marks never blink empty.
    if (baselineLines === null) {
      collectionRef.current?.clear()
      return
    }
    // Why: a fresh baseline paints on the leading edge so the marks land with it, not 200ms later.
    const sincePaint = Date.now() - lastPaintAtRef.current
    const delay =
      paintedBaselineRef.current === baselineLines
        ? Math.min(GIT_GUTTER_DEBOUNCE_MS, Math.max(0, GIT_GUTTER_MAX_WAIT_MS - sincePaint))
        : 0
    const timer = setTimeout(() => {
      const decorations = buildGitGutterDecorations(
        computeGitGutterHunks(baselineLines, splitGitGutterLines(content))
      )
      // Why: create empty and always paint through set(), so first and later paints share a path.
      if (collectionRef.current === null) {
        collectionRef.current = editorInstance.createDecorationsCollection([])
      }
      collectionRef.current.set(decorations)
      lastPaintAtRef.current = Date.now()
      paintedBaselineRef.current = baselineLines
    }, delay)
    return () => {
      clearTimeout(timer)
    }
  }, [baselineLines, content, editorInstance])

  useEffect(
    () => () => {
      collectionRef.current?.clear()
      collectionRef.current = null
    },
    []
  )
}
