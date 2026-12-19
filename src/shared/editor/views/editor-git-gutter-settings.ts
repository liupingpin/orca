/** Unset means on, so no default needs persisting; readers test `!== false`. */
export type EditorGitGutterSettings = {
  /** Change marks (added / modified / deleted) beside line numbers and in the overview ruler. */
  editorGitGutter?: boolean
}
