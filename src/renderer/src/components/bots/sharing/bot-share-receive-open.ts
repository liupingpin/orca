// A shared bot link to receive: from `orca://bots/share/<id>`, or pasted in New bot → From a link.
import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { BotShareReview } from '../../../../../shared/bots/bot-share-received'

/** A link to review, or `paste` to ask for one; `key` remounts the flow when the same link opens again.
 *  `review`: an imported file's, already read, so the flow opens on it. */
export type BotShareReceiveRequest = {
  shareId: string | null
  key: number
  review?: BotShareReview
}

let request: BotShareReceiveRequest | null = null
let opened = 0
const listeners = new Set<() => void>()

function publish(next: BotShareReceiveRequest | null): void {
  request = next
  for (const listener of listeners) {
    listener()
  }
}

/** Opens a link's review; null asks for a link first. */
export function openBotShareLink(shareId: string | null): void {
  opened += 1
  publish({ shareId, key: opened })
}

/** Import: pick an exported bot file and open its review, as a link's opens. */
export async function openBotShareFile(): Promise<void> {
  try {
    const review = await window.api.botFile.import()
    if (review) {
      opened += 1
      publish({ shareId: review.shareId, key: opened, review })
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    toast.error(
      translate('bots.share.importFailed', 'Orca could not import this file: {{why}}', {
        why: message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      })
    )
  }
}

export function closeBotShareLink(): void {
  publish(null)
}

export function useBotShareReceiveRequest(): BotShareReceiveRequest | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => request
  )
}
