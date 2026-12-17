import { useCallback, useEffect } from 'react'
import { useAppStore } from '@/store'
import { useSourceControlAi } from '../ai/use-ai'
import { useSourceControlReviewChangesAi } from '../ai/use-review-changes-ai'
import { useSourceControlFileListing } from '../listing/use-file-listing'
import { useReviewIgnoreRules } from '../listing/use-review-ignore-rules'
import { useSourceControlReviewContext } from '../review/use-review-context'
import { useSourceControlPanelState } from './use-panel-state'

/** Keep data foundation separate from action hooks so flows cannot become dependencies of the state they mutate. */
export function useSourceControlPanelFoundation() {
  const panelState = useSourceControlPanelState()
  const updateSettingsOrThrow = useCallback(
    (...args: Parameters<ReturnType<typeof useAppStore.getState>['updateSettingsOrThrow']>) =>
      useAppStore.getState().updateSettingsOrThrow(...args),
    []
  )
  const reviewContext = useSourceControlReviewContext(panelState)
  const {
    activeConnectionId,
    activeGroupId,
    activeRemoteActionSequence,
    activeRepo,
    activeRepoTarget,
    activeSourceControlLaunchPlatform,
    activeWorktreeId,
    activeGitStatusHead,
    branchEntries,
    branchName,
    branchSummary,
    changeScope,
    changeScopeMenuOpen,
    collapsedSections,
    commitScopeFiles,
    collapsedTreeDirs,
    commitError,
    commitErrorDraft,
    conflictOperation,
    entries,
    filterQuery,
    gitStatusLoaded,
    isBranchVisible,
    isFolder,
    isMac,
    openSettingsPage,
    openSettingsTarget,
    refreshActiveGitStatusAfterMutation,
    remoteActionError,
    repositoryHuge,
    reviewViewScope,
    rightSidebarTab,
    sourceControlGroupOrder,
    sourceControlRef,
    sourceControlViewMode,
    updateRepo,
    updateSettings,
    worktreeMap,
    worktreePath
  } = panelState

  const reviewIgnoreRules = useReviewIgnoreRules({
    enabled: reviewViewScope === 'review' && !isFolder,
    target: activeRepoTarget,
    worktreeId: activeWorktreeId,
    worktreePath,
    connectionId: activeConnectionId,
    entries
  })
  const listing = useSourceControlFileListing({
    activeRemoteActionSequence,
    activeRepoTarget,
    activeWorktreeId,
    branchEntries,
    branchName,
    branchSummary,
    changeScope,
    collapsedSections,
    collapsedTreeDirs,
    commitScopeFiles,
    compareBaseRef: reviewContext.compareBaseRef,
    entries,
    filterQuery,
    headOid: gitStatusLoaded ? (activeGitStatusHead ?? null) : undefined,
    isBranchVisible,
    isFolder,
    // History feeds only the scope menu and a picked commit's existence check.
    isGitHistoryNeeded: changeScopeMenuOpen || changeScope.kind === 'commit',
    isMac,
    refreshActiveGitStatusAfterMutation,
    remoteActionError,
    repositoryHuge,
    reviewIgnoreRules,
    rightSidebarTab,
    sourceControlGroupOrder,
    sourceControlRef,
    sourceControlViewMode,
    worktreeMap,
    worktreePath
  })
  const ai = useSourceControlAi({
    settings: panelState.settings,
    target: activeRepoTarget,
    activeRepo: activeRepo ?? null,
    activeWorktreeId,
    activeConnectionId,
    activeGroupId,
    activeSourceControlLaunchPlatform,
    conflictOperation,
    unresolvedConflicts: listing.unresolvedConflicts,
    stagedEntries: listing.grouped.staged,
    worktreePath,
    commitMessage: commitErrorDraft,
    commitError,
    pushRecoveryPrompt: listing.pushRecovery?.prompt ?? null,
    updateSettings,
    updateSettingsOrThrow,
    updateRepo,
    openSettingsTarget,
    openSettingsPage
  })
  const {
    setCommitGenerationDialogOpen,
    setPullRequestGenerationDialogOpen,
    setResolveConflictsComposerOpen,
    sourceControlAiActionsVisible
  } = ai
  const reviewChangesAi = useSourceControlReviewChangesAi({
    activeWorktreeId,
    worktreePath,
    reviewScopedGrouped: listing.reviewScopedGrouped,
    reviewScopedBranchEntries: listing.reviewScopedBranchEntries,
    compareBaseRef: reviewContext.compareBaseRef,
    reviewIgnoreActive: listing.reviewIgnoreActive,
    reviewIgnoredCount: listing.reviewIgnoredCount
  })
  const { setReviewChangesComposerOpen } = reviewChangesAi

  useEffect(() => {
    if (sourceControlAiActionsVisible) {
      return
    }
    setResolveConflictsComposerOpen(false)
    setCommitGenerationDialogOpen(false)
    setPullRequestGenerationDialogOpen(false)
    setReviewChangesComposerOpen(false)
  }, [
    setCommitGenerationDialogOpen,
    setPullRequestGenerationDialogOpen,
    setResolveConflictsComposerOpen,
    setReviewChangesComposerOpen,
    sourceControlAiActionsVisible
  ])

  return { ...panelState, ...reviewContext, ...listing, ...ai, ...reviewChangesAi }
}

export type SourceControlPanelFoundation = ReturnType<typeof useSourceControlPanelFoundation>
