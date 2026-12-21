import { useEffect } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { getConnectionIdForFileFromState } from '@/lib/workspace/ownership/connection-owner-resolution'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { selectRepoByIdForActiveWorkspace } from '@/store/repos/active-workspace-repository'
import { getRepoRowIdentity } from '@/store/repos/repo-host-identity'
import { getWorkspaceExcludeRoot } from '@/store/workspaces/excluded-paths/workspace-exclude-root'
import {
  getRepoExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { normalizeCodeWorkspaceFileBinding } from '../../../../shared/workspace/code-workspace/code-workspace-binding'
import { getRepositoryCodeWorkspaceSectionId } from '../settings/repository/code-workspace/RepositoryCodeWorkspaceSection'
import {
  listCodeWorkspaceCandidates,
  resolveCodeWorkspaceFileContext
} from './code-workspace-file-access'

const DISMISSED_STORAGE_KEY = 'orca.codeWorkspaceSuggestion.dismissed.v1'
const MAX_DISMISSED = 200

/** Projects already offered (or found to have nothing) this session, so switching does not repeat it. */
const offeredThisSession = new Set<string>()

function readDismissed(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(DISMISSED_STORAGE_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

function dismiss(repoIdentity: string): void {
  try {
    const next = [...readDismissed().filter((id) => id !== repoIdentity), repoIdentity]
    window.localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(next.slice(-MAX_DISMISSED)))
  } catch {
    // Only a later session's offer depends on this.
  }
}

type ProjectTarget = { repoId: string; repoIdentity: string; hostId: ExecutionHostId }

function openCodeWorkspaceSettings(repoId: string): void {
  const store = useAppStore.getState()
  store.openSettingsTarget({
    pane: 'repo',
    repoId,
    sectionId: getRepositoryCodeWorkspaceSectionId(repoId)
  })
  store.openSettingsPage()
}

function offer({ repoId, repoIdentity, hostId }: ProjectTarget, files: string[]): void {
  const [only] = files
  const id = toast.info(
    translate('settings.codeWorkspace.suggestion.title', 'Use the VS Code workspace file?'),
    {
      description:
        files.length === 1
          ? translate(
              'settings.codeWorkspace.suggestion.single',
              '{{file}} is in this workspace. Binding it applies its files.exclude and search.exclude rules to every workspace of this project.',
              { file: only }
            )
          : translate(
              'settings.codeWorkspace.suggestion.multiple',
              'This workspace has {{count}} .code-workspace files. Choose one in project settings to apply its exclude rules.',
              { count: files.length }
            ),
      duration: Infinity,
      action: {
        label:
          files.length === 1
            ? translate('settings.codeWorkspace.bind', 'Bind')
            : translate('settings.codeWorkspace.suggestion.choose', 'Choose…'),
        onClick: () => {
          if (files.length === 1) {
            void useAppStore.getState().updateRepo(repoId, { codeWorkspaceFile: only }, { hostId })
          } else {
            openCodeWorkspaceSettings(repoId)
          }
        }
      },
      cancel: {
        label: translate('settings.codeWorkspace.suggestion.dismiss', "Don't Ask Again"),
        onClick: () => {
          dismiss(repoIdentity)
          toast.dismiss(id)
        }
      }
    }
  )
}

/**
 * Once per project and session, offers the `.code-workspace` files at the
 * active workspace's root: bind the only one, choose among several in project
 * settings, or never ask again for this project.
 */
export function useCodeWorkspaceBindSuggestion(): void {
  const worktreeId = useAppStoreKey('activeWorktreeId')
  const worktree = useAppStore((s) =>
    s.activeWorktreeId ? s.getKnownWorktreeById(s.activeWorktreeId) : undefined
  )
  const rootPath = getWorkspaceExcludeRoot(worktree)
  const repo = useAppStore((s) => selectRepoByIdForActiveWorkspace(s, worktree?.repoId ?? null))
  const connectionId = useAppStore((s) =>
    s.activeWorktreeId && rootPath
      ? getConnectionIdForFileFromState(s, s.activeWorktreeId, rootPath)
      : undefined
  )
  const repoId = repo?.id ?? null
  const repoIdentity = repo ? getRepoRowIdentity(repo) : null
  const hostId = repo ? getRepoExecutionHostId(repo) : null
  const bound = normalizeCodeWorkspaceFileBinding(repo?.codeWorkspaceFile) !== undefined
  useEffect(() => {
    if (
      !worktreeId ||
      !rootPath ||
      !repoId ||
      !repoIdentity ||
      !hostId ||
      bound ||
      connectionId === undefined ||
      offeredThisSession.has(repoIdentity) ||
      readDismissed().includes(repoIdentity)
    ) {
      return
    }
    const context = resolveCodeWorkspaceFileContext(worktreeId, rootPath)
    if (!context) {
      return
    }
    let cancelled = false
    void listCodeWorkspaceCandidates(context)
      .then((files) => {
        if (cancelled || offeredThisSession.has(repoIdentity)) {
          return
        }
        // Also when there is nothing to offer: later activations need not read again this session.
        offeredThisSession.add(repoIdentity)
        if (files.length > 0) {
          offer({ repoId, repoIdentity, hostId }, files)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [bound, connectionId, hostId, repoId, repoIdentity, rootPath, worktreeId])
}
