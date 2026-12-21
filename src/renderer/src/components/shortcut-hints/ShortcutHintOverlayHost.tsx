import type React from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { ShortcutHintOverlay } from './ShortcutHintOverlay'
import { useShortcutHintOverlay } from './useShortcutHintOverlay'

const platform = getShortcutPlatform()

function ShortcutHintOverlayListener(): React.JSX.Element | null {
  return <ShortcutHintOverlay entries={useShortcutHintOverlay(platform)} />
}

/** Mounts the held-modifier listener only while shortcut hints are on, so off costs nothing. */
export function ShortcutHintOverlayHost(): React.JSX.Element | null {
  const enabled = useAppStoreKey('settings', (settings) => settings?.shortcutHintsEnabled === true)
  return enabled ? <ShortcutHintOverlayListener /> : null
}
