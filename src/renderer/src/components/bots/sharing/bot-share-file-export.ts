// Export, in builds without Orca Cloud: the Share dialog's package saved to a file anyone can import.
import { toast } from 'sonner'
import type { Translate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'

/** Null once saved or canceled; the reason to show when it failed. */
export async function exportBotToFile(
  bot: Pick<Bot, 'id'>,
  candidateId: string,
  note: string,
  t: Translate
): Promise<string | null> {
  try {
    const saved = await window.api.botFile.export({ botId: bot.id, candidateId, note })
    if (saved) {
      toast.success(t('bots.share.exported', 'Exported to {{path}}', { path: saved }))
    }
    return null
  } catch (error) {
    return error instanceof Error
      ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      : String(error)
  }
}
