/**
 * Scope ring with a solid pointer, after JetBrains' "Select Opened File". Lucide's Crosshair has a
 * hollow center that reads as a bare circle at 14px; the filled pointer is what makes it legible.
 */
export function RevealInWorkspaceIcon({ className }: { className?: string }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true" focusable="false">
      <path
        d="M12.77 20.77A8.8 8.8 0 1 1 19.98 15.72"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path d="M8.4 7.5 17.4 11.6 13.6 13 12.6 17.1Z" fill="currentColor" />
    </svg>
  )
}
