import { normalizeJiraProjectReference } from '../../../../shared/jira/jira-project-reference'
import { normalizeCodeWorkspaceFileUpdate } from '../../../../shared/workspace/code-workspace/code-workspace-binding'
import type { RepoUpdate } from './repo-state'

/** Normalizes the project's links to a Jira project and a .code-workspace file, dropping invalid ones. */
export function sanitizeRepoReferenceUpdates(sanitized: RepoUpdate): void {
  if ('defaultJiraProject' in sanitized) {
    const reference = normalizeJiraProjectReference(sanitized.defaultJiraProject)
    if (reference === undefined) {
      delete sanitized.defaultJiraProject
    } else {
      sanitized.defaultJiraProject = reference
    }
  }
  if ('codeWorkspaceFile' in sanitized) {
    const binding = normalizeCodeWorkspaceFileUpdate(sanitized.codeWorkspaceFile)
    if (binding === undefined) {
      delete sanitized.codeWorkspaceFile
    } else {
      sanitized.codeWorkspaceFile = binding
    }
  }
}
