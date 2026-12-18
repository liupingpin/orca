import { createContext, useContext } from 'react'

/** Runs a code block's shell command in a terminal; undefined where the chat has no workspace. */
export const NativeChatCodeRunContext = createContext<((command: string) => void) | undefined>(
  undefined
)

export function useNativeChatCodeRun(): ((command: string) => void) | undefined {
  return useContext(NativeChatCodeRunContext)
}
