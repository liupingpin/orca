import { useState } from 'react'
import type { MobilePairingConnectionMode } from '../../../../shared/remote-runtime/pairing/mobile-pairing-connection-mode'

/** This build has no Orca Relay, so MobilePage and MobilePane always pair over LAN or Tailscale. */
export function useMobilePairingConnectionMode(): [
  MobilePairingConnectionMode,
  React.Dispatch<React.SetStateAction<MobilePairingConnectionMode>>
] {
  const [, setConnectionMode] = useState<MobilePairingConnectionMode>('local-only')
  return ['local-only', setConnectionMode]
}
