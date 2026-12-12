import { randomUUID } from "node:crypto"
import {
  AiProviderEnum,
  AiUsageEventType,
  MediaTypeEnum,
  OpenCodeGoModelEnum,
  RecommendationInputItemType,
  RecommendationItemType,
} from "@movie-tracker/types"
import { Injectable, Logger } from "@nestjs/common"
import { AiService } from "@/services/ai/ai.service"
import {
  AcceptRecommendationCandidatesFn,
  GenerateRecommendationsArgsDto,
} from "@/services/recommendationGenerator/dto/generateRecommendations.dto"
import {
  createRecommendationBatchSchema,
  recommendationTasteSummarySchema,
} from "@/services/recommendationGenerator/recommendation.schemas"
import {
  buildRecommendationChunkPrompt,
  buildRecommendationUserPrompt,
  COMPACT_ITEMS_HEADER,
  RECOMMENDATION_CHUNK_SYSTEM_PROMPT,
  RECOMMENDATION_SYSTEM_PROMPT,
  RecommendationTasteContext,
} from "@/services/recommendationGenerator/recommendationPrompt"
import { AiProviderInvalidResponseError, AiProviderTokenLimitError } from "@/shared/errors/ai"
import {
  RecommendationEmptyItemsError,
  RecommendationGenerationError,
  RecommendationInvalidCountError,
} from "@/shared/errors/recommendation"
import { mapTasksWithConcurrency } from "@/shared/utils/mapTasksWithConcurrency"
import { normalizeRecommendationTitle } from "@/shared/utils/normalizeRecommendationTitle"

const RECOMMENDATION_AI_PROVIDER = AiProviderEnum.OPENCODE_GO
const RECOMMENDATION_AI_MODEL = OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH
export const DIRECT_PROMPT_MAX_TOKENS = 24_000
const TASTE_CHUNK_MAX_TOKENS = 18_000
const CHARS_PER_TOKEN_ESTIMATE = 3.5
const CHUNK_SUMMARY_ATTEMPTS = 2
const TOP_UP_ATTEMPTS = 4
const TASTE_CHUNK_CONCURRENCY = 10

@Injectable()
export class RecommendationGeneratorService {
  private readonly logger = new Logger(RecommendationGeneratorService.name)

  constructor(private readonly aiService: AiService) {}

  private sanitizeTableCell(value?: string): string {
    if (!value) {
      return ""
    }

    return value
      .replace(/\|/g, "/")
      .replace(/\s+/g, " ")
      .trim()
  }

  private formatCompactInputItem(item: RecommendationInputItemType): string {
    const title = this.sanitizeTableCell(item.title)
    const originalTitle = item.originalTitle && item.originalTitle !== item.title
      ? this.sanitizeTableCell(item.originalTitle)
      : ""
    const releaseYear = item.releaseYear !== undefined ? String(item.releaseYear) : ""
    const rating = item.rating !== undefined ? String(item.rating) : ""
    const review = this.sanitizeTableCell(item.review)
    const note = this.sanitizeTableCell(item.note)

    return `${item.mediaType}|${title}|${originalTitle}|${releaseYear}|${rating}|${review}|${note}`
  }

  private formatExcludedRecommendations(items: Iterable<RecommendationItemType>): string {
    const lines = Array.from(
      items,
      item => `${item.mediaType}|${this.sanitizeTableCell(item.title)}|${item.releaseYear > 0 ? item.releaseYear : ""}`,
    )

    return lines.length ? lines.join("\n") : "none"
  }

  private estimatePromptTokens(text: string): number {
    return Math.ceil(text.length / CHARS_PER_TOKEN_ESTIMATE)
  }

  private splitLinesByTokenBudget(
    lines: string[],
    maxTokensPerChunk = TASTE_CHUNK_MAX_TOKENS,
  ): string[] {
    if (!lines.length) {
      return []
    }

    const headerTokens = this.estimatePromptTokens(`${COMPACT_ITEMS_HEADER}\n`)
    const chunks: string[] = []
    let currentLines: string[] = []
    let currentTokens = headerTokens

    for (const line of lines) {
      const lineTokens = this.estimatePromptTokens(`${line}\n`)

      if (currentLines.length > 0 && currentTokens + lineTokens > maxTokensPerChunk) {
        chunks.push([COMPACT_ITEMS_HEADER, ...currentLines].join("\n"))
        currentLines = [line]
        currentTokens = headerTokens + lineTokens
        continue
      }

      currentLines.push(line)
      currentTokens += lineTokens
    }

    if (currentLines.length > 0) {
      chunks.push([COMPACT_ITEMS_HEADER, ...currentLines].join("\n"))
    }

    return chunks
  }

  private getMediaTitleKey(args: { mediaType: MediaTypeEnum, title: string }): string {
    return `${args.mediaType}:${normalizeRecommendationTitle(args.title)}`
  }

  private getMediaIdentityKey(args: { mediaType: MediaTypeEnum, title: string, releaseYear: number }): string {
    return `${this.getMediaTitleKey(args)}:${args.releaseYear}`
  }

  private buildSourceTitleKeys(items: RecommendationInputItemType[]): Set<string> {
    const keys = new Set<string>()

    for (const item of items) {
      keys.add(this.getMediaTitleKey({ mediaType: item.mediaType, title: item.title }))

      if (item.originalTitle) {
        keys.add(this.getMediaTitleKey({ mediaType: item.mediaType, title: item.originalTitle }))
      }
    }

    return keys
  }

  private getCandidateCount(missingCount: number, tokenLimitRetry: boolean): number {
    if (tokenLimitRetry) {
      return missingCount + 2
    }

    const buffer = Math.min(8, Math.max(3, Math.ceil(missingCount * 0.4)))
    return missingCount + buffer
  }

  private getMaxTokens(candidateCount: number, tokenLimitRetry: boolean): number {
    return (2000 + candidateCount * 180) * (tokenLimitRetry ? 2 : 1)
  }

  private filterCandidates(args: {
    candidates: RecommendationItemType[]
    sourceTitleKeys: ReadonlySet<string>
    excludedByIdentity: ReadonlyMap<string, RecommendationItemType>
  }): { accepted: RecommendationItemType[], rejected: RecommendationItemType[] } {
    const seenIdentityKeys = new Set<string>()
    const accepted: RecommendationItemType[] = []
    const rejected: RecommendationItemType[] = []

    for (const item of args.candidates) {
      const recommendation: RecommendationItemType = {
        ...item,
        title: item.title.trim().replace(/\s+/g, " "),
        reason: item.reason.trim(),
      }
      const sourceTitleKey = this.getMediaTitleKey(recommendation)
      const identityKey = this.getMediaIdentityKey(recommendation)

      if (
        args.sourceTitleKeys.has(sourceTitleKey)
        || args.excludedByIdentity.has(identityKey)
        || seenIdentityKeys.has(identityKey)
      ) {
        rejected.push(recommendation)
        continue
      }

      seenIdentityKeys.add(identityKey)
      accepted.push(recommendation)
    }

    return { accepted, rejected }
  }

  private addToExclusionMap(
    map: Map<string, RecommendationItemType>,
    items: RecommendationItemType[],
  ): void {
    for (const item of items) {
      const key = this.getMediaIdentityKey(item)
      if (!map.has(key)) {
        map.set(key, item)
      }
    }
  }

  private async summarizeChunk(args: {
    serializedItems: string
    chunkIndex: number
    chunksCount: number
    cacheKey: string
    onUsage?: (usage: AiUsageEventType) => void
  }): Promise<string> {
    let validationFeedback: string | undefined

    for (let attempt = 0; attempt < CHUNK_SUMMARY_ATTEMPTS; attempt++) {
      const maxTokens = 4000 * (attempt + 1)

      try {
        const response = await this.aiService.generateStructured({
          provider: RECOMMENDATION_AI_PROVIDER,
          model: RECOMMENDATION_AI_MODEL,
          systemPrompt: RECOMMENDATION_CHUNK_SYSTEM_PROMPT,
          userPrompt: buildRecommendationChunkPrompt({
            serializedItems: args.serializedItems,
            chunkIndex: args.chunkIndex,
            chunksCount: args.chunksCount,
            validationFeedback,
          }),
          schemaName: "media_taste_summary",
          schema: recommendationTasteSummarySchema,
          cacheKey: args.cacheKey,
          temperature: 0.2,
          maxTokens,
          disableReasoning: true,
          retryCount: 1,
          onUsage: args.onUsage,
        })

        return response.summary
      }
      catch (error) {
        if (!(error instanceof AiProviderInvalidResponseError)) {
          throw error
        }

        const isTokenLimit = error instanceof AiProviderTokenLimitError
        this.logger.warn({
          chunkIndex: args.chunkIndex,
          chunksCount: args.chunksCount,
          attempt: attempt + 1,
          isTokenLimit,
        }, "Taste summary chunk attempt failed")

        if (attempt + 1 >= CHUNK_SUMMARY_ATTEMPTS) {
          throw error
        }

        validationFeedback = isTokenLimit
          ? "The previous summary exceeded the token budget. Return a more concise summary as valid JSON."
          : "Return a valid JSON object matching the supplied schema."
      }
    }

    throw new AiProviderInvalidResponseError()
  }

  private async buildTasteContext(
    items: RecommendationInputItemType[],
    cacheKey: string,
    onUsage?: (usage: AiUsageEventType) => void,
  ): Promise<RecommendationTasteContext> {
    const formattedLines = items.map(item => this.formatCompactInputItem(item))
    const serializedItems = [COMPACT_ITEMS_HEADER, ...formattedLines].join("\n")
    const estimatedTokens = this.estimatePromptTokens(serializedItems)

    if (estimatedTokens <= DIRECT_PROMPT_MAX_TOKENS) {
      return { mode: "direct", serializedItems }
    }

    const serializedChunks = this.splitLinesByTokenBudget(formattedLines, TASTE_CHUNK_MAX_TOKENS)
    const chunksCount = serializedChunks.length

    this.logger.debug({
      itemsCount: items.length,
      estimatedTokens,
      chunksCount,
    }, "Input list exceeded direct prompt token budget, falling back to chunked taste summaries")

    const tasteSummaries = await mapTasksWithConcurrency({
      items: serializedChunks.map((chunk, chunkIndex) => ({ serializedItems: chunk, chunkIndex })),
      concurrency: TASTE_CHUNK_CONCURRENCY,
      fn: ({ serializedItems: chunkItems, chunkIndex }) => this.summarizeChunk({
        serializedItems: chunkItems,
        chunkIndex,
        chunksCount,
        cacheKey,
        onUsage,
      }),
    })

    return { mode: "summaries", tasteSummaries }
  }

  private async requestCandidateBatch(args: {
    tasteContext: RecommendationTasteContext
    missingCount: number
    excludedByIdentity: ReadonlyMap<string, RecommendationItemType>
    cacheKey: string
    attempt: number
    tokenLimitRetry: boolean
    validationFeedback?: string
    onUsage?: (usage: AiUsageEventType) => void
  }): Promise<
    | { candidates: RecommendationItemType[] }
    | { tokenLimitRetry: boolean, validationFeedback: string }
  > {
    const candidateCount = this.getCandidateCount(args.missingCount, args.tokenLimitRetry)
    const maxTokens = this.getMaxTokens(candidateCount, args.tokenLimitRetry)

    try {
      const batch = await this.aiService.generateStructured({
        provider: RECOMMENDATION_AI_PROVIDER,
        model: RECOMMENDATION_AI_MODEL,
        systemPrompt: RECOMMENDATION_SYSTEM_PROMPT,
        userPrompt: buildRecommendationUserPrompt({
          tasteContext: args.tasteContext,
          count: candidateCount,
          excludedRecommendations: this.formatExcludedRecommendations(args.excludedByIdentity.values()),
          validationFeedback: args.validationFeedback,
        }),
        schemaName: "media_recommendations",
        schema: createRecommendationBatchSchema(1, candidateCount),
        cacheKey: args.cacheKey,
        temperature: 0.9,
        maxTokens,
        disableReasoning: true,
        retryCount: 1,
        onUsage: args.onUsage,
      })

      return { candidates: batch.recommendations }
    }
    catch (error) {
      if (!(error instanceof AiProviderInvalidResponseError)) {
        throw error
      }

      const tokenLimitRetry = error instanceof AiProviderTokenLimitError
      this.logger.warn({
        attempt: args.attempt + 1,
        missingCount: args.missingCount,
        candidateCount,
        tokenLimitRetry,
      }, "Recommendation generation attempt returned invalid structured output")

      if (args.attempt >= TOP_UP_ATTEMPTS) {
        throw error
      }

      return {
        tokenLimitRetry,
        validationFeedback: tokenLimitRetry
          ? "The previous response exceeded the token budget. Keep reasons concise and return complete valid JSON."
          : "Return a valid JSON object matching the supplied schema.",
      }
    }
  }

  async generate<T = RecommendationItemType>(args: GenerateRecommendationsArgsDto<T>): Promise<T[]> {
    if (!args.items.length) {
      throw new RecommendationEmptyItemsError()
    }

    if (!Number.isInteger(args.count) || args.count < 1) {
      throw new RecommendationInvalidCountError({ count: args.count })
    }

    const cacheKey = args.cacheKey ?? randomUUID()
    const sourceTitleKeys = this.buildSourceTitleKeys(args.items)
    const excludedByIdentity = new Map<string, RecommendationItemType>()
    this.addToExclusionMap(excludedByIdentity, args.previousRecommendations ?? [])

    const tasteContext = await this.buildTasteContext(args.items, cacheKey, args.onUsage)
    const acceptedResults: T[] = []
    let validationFeedback: string | undefined
    let tokenLimitRetry = false

    const acceptCandidates: AcceptRecommendationCandidatesFn<T> = args.acceptCandidates
      ?? (async ({ candidates, neededCount }) => ({
        accepted: candidates.slice(0, neededCount) as unknown as T[],
        rejected: [],
      }))

    for (let attempt = 0; attempt <= TOP_UP_ATTEMPTS; attempt++) {
      const missingCount = args.count - acceptedResults.length
      const batchResult = await this.requestCandidateBatch({
        tasteContext,
        missingCount,
        excludedByIdentity,
        cacheKey,
        attempt,
        tokenLimitRetry,
        validationFeedback,
        onUsage: args.onUsage,
      })

      if (!("candidates" in batchResult)) {
        tokenLimitRetry = batchResult.tokenLimitRetry
        validationFeedback = batchResult.validationFeedback
        continue
      }

      const filtered = this.filterCandidates({
        candidates: batchResult.candidates,
        sourceTitleKeys,
        excludedByIdentity,
      })
      this.addToExclusionMap(excludedByIdentity, filtered.rejected)
      tokenLimitRetry = false

      if (!filtered.accepted.length) {
        validationFeedback = "All returned recommendations were duplicates or already present in the exclusion lists. Return only new, real titles."
        this.logger.warn({
          attempt: attempt + 1,
          missingCount,
          rejectedCount: filtered.rejected.length,
        }, "All recommendation candidates were filtered out")
        continue
      }

      const acceptance = await acceptCandidates({
        candidates: filtered.accepted,
        neededCount: missingCount,
      })

      acceptedResults.push(...acceptance.accepted)
      if (acceptedResults.length >= args.count) {
        return acceptedResults.slice(0, args.count)
      }

      this.addToExclusionMap(excludedByIdentity, filtered.accepted)
      validationFeedback = `Only ${acceptance.accepted.length} valid recommendations remained after filtering and catalog verification. Return only real, distinct titles that are not in the exclusion lists.`

      this.logger.warn({
        attempt: attempt + 1,
        requestedCount: args.count,
        generatedCount: acceptedResults.length,
        acceptedInAttempt: acceptance.accepted.length,
        rejectedInAttempt: filtered.rejected.length + acceptance.rejected.length,
      }, "Recommendation attempt fell short of target count, requesting top-up")
    }

    this.logger.error({
      requestedCount: args.count,
      generatedCount: acceptedResults.length,
      attempts: TOP_UP_ATTEMPTS + 1,
    }, "Exhausted recommendation generation attempts")

    throw new RecommendationGenerationError({
      details: {
        requestedCount: args.count,
        generatedCount: acceptedResults.length,
        topUpAttempts: TOP_UP_ATTEMPTS,
      },
    })
  }
}
