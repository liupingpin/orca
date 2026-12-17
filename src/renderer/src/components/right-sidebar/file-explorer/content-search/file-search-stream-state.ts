import type {
  SearchFileResult,
  SearchResult
} from '../../../../../../shared/file-search/code-search-types'
import { normalizeSearchFileMatchCount } from '../../../../../../shared/file-search/search-match-count'

/** Files streamed so far for one search, kept per root in the order the settled result lists roots. */
export class FileSearchStreamState {
  private readonly filesByRoot: Map<string, SearchFileResult[]>

  constructor(private readonly rootOrder: readonly string[]) {
    this.filesByRoot = new Map(rootOrder.map((rootPath) => [rootPath, []]))
  }

  add(rootPath: string, files: readonly SearchFileResult[]): void {
    this.filesByRoot.get(rootPath)?.push(...files)
  }

  /** Truncation waits for the settled result, so a running snapshot never claims it. */
  snapshot(maxFiles: number): SearchResult {
    const files = this.rootOrder.flatMap((root) => this.filesByRoot.get(root) ?? [])
    return {
      files: files.length > maxFiles ? files.slice(0, maxFiles) : files,
      totalMatches: files.reduce((sum, file) => sum + normalizeSearchFileMatchCount(file), 0),
      truncated: false
    }
  }
}
