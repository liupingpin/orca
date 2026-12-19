/** Unset means none, so no default needs persisting. */
export type FilesExcludeGlobalSettings = {
  /**
   * Patterns hidden from the file tree, Quick Open and searches in every
   * project (e.g. Unity `*.meta`, which must stay under version control).
   * Merged with each workspace's own `excludedPaths`; same vocabulary.
   */
  filesExcludePatterns?: string[]
}
