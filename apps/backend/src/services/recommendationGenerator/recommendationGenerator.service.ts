import { randomUUID } from "node:crypto"
import {
  MediaTypeEnum,
  RecommendationInputItemType,
  RecommendationItemType,
} from "@movie-tracker/types"
import { Injectable, Logger } from "@nestjs/common"
import { AiService } from "@/services/ai/ai.service"
import {
  createRecommendationBatchSchema,
  recommendationTasteSummarySchema,
} from "@/services/recommendationGenerator/recommendation.schemas"
import {
  buildRecommendationChunkPrompt,
  buildRecommendationUserPrompt,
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
import { convertArrayToChunks } from "@/shared/utils/convertArrayToChunks"
import { mapTasksWithConcurrency } from "@/shared/utils/mapTasksWithConcurrency"
import { normalizeRecommendationTitle } from "@/shared/utils/normalizeRecommendationTitle"

export const DIRECT_GENERATION_MAX_ITEMS = 40
const CHUNK_SUMMARY_ATTEMPTS = 2
const TOP_UP_ATTEMPTS = 4
const TASTE_CHUNK_SIZE = 100
const TASTE_CHUNK_CONCURRENCY = 10

export interface CandidateAcceptanceResult<T> {
  accepted: T[]
  rejected: RecommendationItemType[]
}

export type AcceptRecommendationCandidatesFn<T> = (args: {
  candidates: RecommendationItemType[]
  neededCount: number
}) => Promise<CandidateAcceptanceResult<T>>

export interface GenerateRecommendationsArgs<T = RecommendationItemType> {
  items: RecommendationInputItemType[]
  count: number
  previousRecommendations?: RecommendationItemType[]
  acceptCandidates?: AcceptRecommendationCandidatesFn<T>
}

@Injectable()
export class RecommendationGeneratorService {
  private readonly logger = new Logger(RecommendationGeneratorService.name)

  constructor(private readonly aiService: AiService) {}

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
    excludedIdentityKeys: ReadonlySet<string>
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
        || args.excludedIdentityKeys.has(identityKey)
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
    items: RecommendationInputItemType[]
    chunkIndex: number
    chunksCount: number
    cacheKey: string
  }): Promise<string> {
    let lastError: unknown
    let validationFeedback: string | undefined

    for (let attempt = 0; attempt < CHUNK_SUMMARY_ATTEMPTS; attempt++) {
      const maxTokens = 4000 * (attempt + 1)

      try {
        const response = await this.aiService.generateStructured({
          systemPrompt: RECOMMENDATION_CHUNK_SYSTEM_PROMPT,
          userPrompt: buildRecommendationChunkPrompt({
            items: args.items,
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
        })

        return response.summary
      }
      catch (error) {
        lastError = error
        if (!(error instanceof AiProviderInvalidResponseError)) {
          throw error
        }

        const isTokenLimit = error instanceof AiProviderTokenLimitError
        validationFeedback = isTokenLimit
          ? "The previous summary exceeded the token budget. Return a more concise summary as valid JSON."
          : "Return a valid JSON object matching the supplied schema."

        this.logger.warn({
          chunkIndex: args.chunkIndex,
          chunksCount: args.chunksCount,
          attempt: attempt + 1,
          isTokenLimit,
        }, "Taste summary chunk attempt failed")
      }
    }

    throw lastError instanceof AiProviderInvalidResponseError
      ? lastError
      : new AiProviderInvalidResponseError({ cause: lastError })
  }

  private async buildTasteContext(
    items: RecommendationInputItemType[],
    cacheKey: string,
  ): Promise<RecommendationTasteContext> {
    if (items.length <= DIRECT_GENERATION_MAX_ITEMS) {
      return { mode: "direct", items }
    }

    const chunks = convertArrayToChunks(items, TASTE_CHUNK_SIZE)
    const chunksCount = chunks.length

    const tasteSummaries = await mapTasksWithConcurrency({
      items: chunks.map((chunk, chunkIndex) => ({ chunk, chunkIndex })),
      concurrency: TASTE_CHUNK_CONCURRENCY,
      fn: ({ chunk, chunkIndex }) => this.summarizeChunk({
        items: chunk,
        chunkIndex,
        chunksCount,
        cacheKey,
      }),
    })

    return { mode: "summaries", tasteSummaries }
  }

  async generate<T = RecommendationItemType>(args: GenerateRecommendationsArgs<T>): Promise<T[]> {
    if (!args.items.length) {
      throw new RecommendationEmptyItemsError()
    }

    if (!Number.isInteger(args.count) || args.count < 1) {
      throw new RecommendationInvalidCountError({ count: args.count })
    }

    const cacheKey = randomUUID()
    const sourceTitleKeys = this.buildSourceTitleKeys(args.items)
    const excludedByIdentity = new Map<string, RecommendationItemType>()
    this.addToExclusionMap(excludedByIdentity, args.previousRecommendations ?? [])

    const tasteContext = await this.buildTasteContext(args.items, cacheKey)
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
      const candidateCount = this.getCandidateCount(missingCount, tokenLimitRetry)
      const maxTokens = this.getMaxTokens(candidateCount, tokenLimitRetry)
      const responseSchema = createRecommendationBatchSchema(1, candidateCount)
      const excludedRecommendations = Array.from(excludedByIdentity.values())

      let batch: { recommendations: RecommendationItemType[] }
      try {
        batch = await this.aiService.generateStructured({
          systemPrompt: RECOMMENDATION_SYSTEM_PROMPT,
          userPrompt: buildRecommendationUserPrompt({
            tasteContext,
            count: candidateCount,
            previousRecommendations: excludedRecommendations,
            validationFeedback,
          }),
          schemaName: "media_recommendations",
          schema: responseSchema,
          cacheKey,
          temperature: 0.9,
          maxTokens,
          disableReasoning: true,
          retryCount: 1,
        })
      }
      catch (error) {
        if (error instanceof AiProviderInvalidResponseError) {
          tokenLimitRetry = error instanceof AiProviderTokenLimitError
          validationFeedback = tokenLimitRetry
            ? "The previous response exceeded the token budget. Keep reasons concise and return complete valid JSON."
            : "Return a valid JSON object matching the supplied schema."

          this.logger.warn({
            attempt: attempt + 1,
            missingCount,
            candidateCount,
            tokenLimitRetry,
          }, "Recommendation generation attempt returned invalid structured output")

          if (attempt < TOP_UP_ATTEMPTS) {
            continue
          }

          throw error
        }

        throw error
      }

      const filtered = this.filterCandidates({
        candidates: batch.recommendations,
        sourceTitleKeys,
        excludedIdentityKeys: new Set(excludedByIdentity.keys()),
      })
      this.addToExclusionMap(excludedByIdentity, filtered.rejected)

      if (!filtered.accepted.length) {
        tokenLimitRetry = false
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
      this.addToExclusionMap(excludedByIdentity, acceptance.rejected)
      tokenLimitRetry = false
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
