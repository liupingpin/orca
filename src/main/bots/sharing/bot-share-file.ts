// Bot sharing through a local file, for builds without Orca Cloud: Export writes the same package a link
// would publish; Import reads one into the same review that Create from a link uses.
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import type { BotShareReview } from '../../../shared/bots/bot-share-received'
import { BOT_SHARE_ERRORS } from '../../../shared/bots/bot-share-errors'
import { readBotPackageArchive } from './bot-package-archive'
import { buildBotPackageContent } from './bot-package-content'
import { archiveRawFiles } from './bot-package-content-files'
import type { NotedCandidate } from './bot-package-export'
import { prepareRecipientContent, reviewOf, type BotRecipientContent } from './bot-share-recipient'
import type { BotShareService } from './bot-share-service'
import type { Bot } from '../../../shared/bot-types'

/** The file a bot exports to and imports from. */
export const BOT_FILE_EXTENSION = 'orcabot'

/** A review made from a file has no link to check again before Create. */
const FILE_SHARE_PREFIX = 'file-'

export function isFileShareId(shareId: string): boolean {
  return shareId.startsWith(FILE_SHARE_PREFIX)
}

/** Writes the noted candidate's package to `filePath`; a secret in it is refused as publishing would. */
export async function exportBotPackageFile(
  candidate: NotedCandidate,
  filePath: string
): Promise<void> {
  const secrets = candidate.content.flags.filter((flag) => flag.kind === 'secret')
  if (secrets.length > 0) {
    const inNote = secrets.every((flag) => flag.where === 'bot.json#setupNote')
    throw new Error(inNote ? BOT_SHARE_ERRORS.noteSecret : BOT_SHARE_ERRORS.blocked)
  }
  await copyFile(candidate.archivePath, filePath)
}

/** Unpacks and checks an exported file, then prepares it as Create would write it; `keep` stores it
 *  under the review's id, as a link's review is stored. */
export async function reviewBotPackageFile(
  filePath: string,
  keep: (recipient: BotRecipientContent) => string
): Promise<BotShareReview> {
  const folder = await mkdtemp(join(tmpdir(), 'orca-bot-import-'))
  const unpacked = join(folder, 'package')
  try {
    const read = await readBotPackageArchive({
      archivePath: filePath,
      destinationDirectory: unpacked
    })
    const content = buildBotPackageContent({
      bot: read.bot,
      files: await archiveRawFiles(unpacked, read.transport)
    })
    // The archive's hash names it: importing the same file again finds the bot made from it.
    const id = `${FILE_SHARE_PREFIX}${read.archiveSha256.slice(0, 40)}`
    const recipient = prepareRecipientContent(
      content,
      {
        shareId: id,
        packageId: read.transport.packageId,
        versionId: id,
        archiveSha256: read.archiveSha256,
        packageDigest: read.transport.botDigest,
        publisher: basename(filePath).slice(0, 200),
        publishedAt: read.transport.createdAt
      },
      read.droppedKeys
    )
    return reviewOf(recipient, keep(recipient))
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

/** Create's check of a review: a file's has no link to ask again, a link's asks the link. */
export async function fileOrLinkReviewed(
  service: Pick<BotShareService, 'reviews' | 'reviewed'>,
  reviewId: string
): Promise<BotRecipientContent> {
  const recipient = service.reviews.get(reviewId)
  return recipient && isFileShareId(recipient.source.shareId)
    ? recipient
    : service.reviewed(reviewId)
}

/** Export: the candidate on screen, with its note, written to `filePath`. */
export async function exportBotShareFile(
  service: Pick<BotShareService, 'deps'>,
  bot: Pick<Bot, 'id'>,
  candidateId: string,
  note: string,
  filePath: string
): Promise<void> {
  const candidate = await service.deps.candidates.withNote(candidateId, note)
  if (!candidate || candidate.botId !== bot.id) {
    throw new Error(BOT_SHARE_ERRORS.expired)
  }
  await exportBotPackageFile(candidate, filePath)
}

/** Import: an exported file, reviewed as a link is, for Create. */
export function reviewBotShareFile(
  service: Pick<BotShareService, 'reviews'>,
  filePath: string
): Promise<BotShareReview> {
  return reviewBotPackageFile(filePath, (recipient) => service.reviews.put(recipient))
}
