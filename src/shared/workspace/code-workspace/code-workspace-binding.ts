/** A project's `.code-workspace` binding, apart from the parser so wire schemas stay dependency-free. */

export const CODE_WORKSPACE_FILE_EXTENSION = '.code-workspace'

const MAX_BINDING_LENGTH = 512

export function isCodeWorkspaceFileName(name: string): boolean {
  const baseName = name.slice(name.lastIndexOf('/') + 1)
  return (
    baseName.toLowerCase().endsWith(CODE_WORKSPACE_FILE_EXTENSION) &&
    baseName.length > CODE_WORKSPACE_FILE_EXTENSION.length
  )
}

/**
 * A `/`-separated path inside each workspace root, or undefined for anything
 * else, so a typo can never name an absolute path, a drive or a parent folder.
 */
export function normalizeCodeWorkspaceFileBinding(raw: unknown): string | undefined {
  if (typeof raw !== 'string') {
    return undefined
  }
  const slashed = raw
    .trim()
    .replace(/\\/g, '/')
    .replace(/^(?:\.\/)+/, '')
  if (
    !slashed ||
    slashed.length > MAX_BINDING_LENGTH ||
    slashed.startsWith('/') ||
    /^[a-zA-Z]:/.test(slashed) ||
    !isCodeWorkspaceFileName(slashed) ||
    slashed.split('/').some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    return undefined
  }
  return slashed
}

/** A repo update's value: null unbinds, a bindable path binds, anything else changes nothing (undefined). */
export function normalizeCodeWorkspaceFileUpdate(raw: unknown): string | null | undefined {
  return raw === null ? null : normalizeCodeWorkspaceFileBinding(raw)
}
