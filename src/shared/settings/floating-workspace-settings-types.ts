/** Main-owned Floating Workspace rollout state; only the profile loader writes these. */
export type FloatingWorkspaceRolloutSettings = {
  /** One-shot migration flag for the floating-workspace default-on rollout; after migration an explicit off sticks. */
  floatingTerminalDefaultedForAllUsers?: boolean
  /** Set by the desktop loader after migrating profiles that hid Floating Workspace. */
  floatingWorkspaceInSettings?: boolean
}
