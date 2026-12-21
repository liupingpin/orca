const MAX_OBSERVED_ENTER_KEYDOWNS_PER_CODE = 8

/** Notes a Windows Enter keydown (IME-processed ones included) under its physical code. */
export function recordObservedWindowsEnterKeydown(
  e: KeyboardEvent,
  observedEnterKeydownTimeStamps: Map<string, number[]>
): void {
  const isEnter =
    (e.key === 'Enter' && e.keyCode === 13) ||
    (e.keyCode === 229 && (e.code === 'Enter' || e.code === 'NumpadEnter'))
  if (!isEnter) {
    return
  }
  const observed = observedEnterKeydownTimeStamps.get(e.code)
  if (!observed) {
    observedEnterKeydownTimeStamps.set(e.code, [e.timeStamp])
  } else if (!e.repeat && observed.length < MAX_OBSERVED_ENTER_KEYDOWNS_PER_CODE) {
    // Auto-repeat shares one physical release.
    observed.push(e.timeStamp)
  }
}
