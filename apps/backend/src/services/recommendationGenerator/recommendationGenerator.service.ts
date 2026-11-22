import { randomUUID } from "node:crypto"
import {
  MediaTypeEnum,
  RecommendationInputItemType,
  RecommendationItemType,
} from "@movie-tracker/types"
import { Injectable } from "@nestjs/common"
import { z } from "zod"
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
} from "@/services/recommendationGenerator/recommendationPrompt"
import { AiProviderInvalidResponseError, AiProviderTokenLimitError } from "@/shared/errors/ai"
import { convertArrayToChunks } from "@/shared/utils/convertArrayToChunks"
import { mapTasksWithConcurrency } from "@/shared/utils/mapTasksWithConcurrency"
import { normalizeRecommendationTitle } from "@/shared/utils/normalizeRecommendationTitle"

const GENERATION_ATTEMPTS = 2
const TOP_UP_ATTEMPTS = 4
const TASTE_CHUNK_SIZE = 100
const TASTE_CHUNK_CONCURRENCY = 10

@Injectable()
export class RecommendationGeneratorService {
  constructor(private readonly aiService: AiService) {}

  private getMediaTitleKey(args: { mediaType: MediaTypeEnum, title: string }): string {
    return `${args.mediaType}:${normalizeRecommendationTitle(args.title)}`
  }

  private getMediaIdentityKey(args: { mediaType: MediaTypeEnum, title: string, releaseYear: number }): string {
    return `${this.getMediaTitleKey(args)}:${args.releaseYear}`
  }

  private validateRecommendations(args: {
    value: unknown
    count: number
    candidateCount: number
    items: RecommendationInputItemType[]
    previousRecommendations: RecommendationItemType[]
    rejectedRecommendations: RecommendationItemType[]
  }): RecommendationItemType[] {
    const schema = createRecommendationBatchSchema(0, args.candidateCount)
    const parsed = schema.parse(args.value)
    const sourceTitleKeys = new Set(args.items.map(item => this.getMediaTitleKey(item)))
    const excludedIdentityKeys = new Set(args.previousRecommendations.map(item => this.getMediaIdentityKey(item)))
    const seenIdentityKeys = new Set<string>()
    const recommendations: RecommendationItemType[] = []

    for (const item of parsed.recommendations) {
      const recommendation: RecommendationItemType = {
        ...item,
        title: item.title.trim().replace(/\s+/g, " "),
        reason: item.reason.trim(),
      }
      const sourceTitleKey = this.getMediaTitleKey(recommendation)
      const identityKey = this.getMediaIdentityKey(recommendation)

      if (
        sourceTitleKeys.has(sourceTitleKey)
        || excludedIdentityKeys.has(identityKey)
        || seenIdentityKeys.has(identityKey)
      ) {
        args.rejectedRecommendations.push(recommendation)
        continue
      }

      seenIdentityKeys.add(identityKey)
      recommendations.push(recommendation)
    }

    return recommendations.slice(0, args.count)
  }

  private async summarizeChunk(args: {
    items: RecommendationInputItemType[]
    chunkIndex: number
    chunksCount: number
    sessionId: string
  }): Promise<string> {
    let lastValidationError: unknown

    for (let attempt = 0; attempt < GENERATION_ATTEMPTS; attempt++) {
      const maxTokens = 4000 * (attempt + 1)
      try {
        const response = await this.aiService.generateStructured({
          systemPrompt: RECOMMENDATION_CHUNK_SYSTEM_PROMPT,
          userPrompt: buildRecommendationChunkPrompt(args),
          schemaName: "media_taste_summary",
          schema: z.toJSONSchema(recommendationTasteSummarySchema),
          sessionId: args.sessionId,
          temperature: 0.2,
          maxTokens,
          disableReasoning: true,
          retryCount: 1,
        })
        return recommendationTasteSummarySchema.parse(response).summary
      }
      catch (error) {
        lastValidationError = error
        if (!(error instanceof AiProviderInvalidResponseError) && !(error instanceof z.ZodError)) {
          throw error
        }
      }
    }

    throw new AiProviderInvalidResponseError({ cause: lastValidationError })
  }

  private async summarizeItems(items: RecommendationInputItemType[], sessionId: string): Promise<string[]> {
    const chunks = convertArrayToChunks(items, TASTE_CHUNK_SIZE)
    const chunksCount = chunks.length

    return mapTasksWithConcurrency({
      items: chunks.map((chunk, chunkIndex) => ({ chunk, chunkIndex })),
      concurrency: TASTE_CHUNK_CONCURRENCY,
      fn: ({ chunk, chunkIndex }) => this.summarizeChunk({
        items: chunk,
        chunkIndex,
        chunksCount,
        sessionId,
      }),
    })
  }

  async generate(args: {
    items: RecommendationInputItemType[]
    count: number
    previousRecommendations?: RecommendationItemType[]
  }): Promise<RecommendationItemType[]> {
    const previousRecommendations = args.previousRecommendations ?? []
    const sessionId = `ses_${randomUUID()}`
    const tasteSummaries = await this.summarizeItems(args.items, sessionId)
    const recommendations: RecommendationItemType[] = []
    const rejectedRecommendations: RecommendationItemType[] = []
    let validationFeedback: string | undefined
    let tokenLimitRetry = false

    for (let attempt = 0; attempt <= TOP_UP_ATTEMPTS; attempt++) {
      const missingCount = args.count - recommendations.length
      const excludedRecommendations = [...previousRecommendations, ...recommendations, ...rejectedRecommendations]
      const candidateCount = attempt === 0
        ? args.count * 2
        : tokenLimitRetry ? missingCount * 2 : Math.max(4, missingCount * 2)
      const maxTokens = (2000 + candidateCount * 180) * (tokenLimitRetry ? 2 : 1)
      const responseSchema = createRecommendationBatchSchema(0, candidateCount)
      let response: unknown
      try {
        response = await this.aiService.generateStructured({
          systemPrompt: RECOMMENDATION_SYSTEM_PROMPT,
          userPrompt: buildRecommendationUserPrompt({
            tasteSummaries,
            count: candidateCount,
            previousRecommendations: excludedRecommendations,
            validationFeedback,
          }),
          schemaName: "media_recommendations",
          schema: z.toJSONSchema(responseSchema),
          sessionId,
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
          if (attempt < TOP_UP_ATTEMPTS) {
            continue
          }
          throw new AiProviderInvalidResponseError({ cause: error })
        }
        throw error
      }

      try {
        const validRecommendations = this.validateRecommendations({
          value: response,
          count: missingCount,
          candidateCount,
          items: args.items,
          previousRecommendations: excludedRecommendations,
          rejectedRecommendations,
        })
        recommendations.push(...validRecommendations)
        if (recommendations.length >= args.count) {
          return recommendations.slice(0, args.count)
        }

        tokenLimitRetry = false
        validationFeedback = `Only ${validRecommendations.length} valid recommendations remained after filtering. Return only new titles that are not in the exclusion lists.`
      }
      catch (error) {
        tokenLimitRetry = false
        validationFeedback = error instanceof Error ? error.message : "The response did not match the required schema."
      }
    }

    throw new AiProviderInvalidResponseError({
      message: "AI provider could not generate enough distinct recommendations.",
      details: {
        requestedCount: args.count,
        generatedCount: recommendations.length,
        topUpAttempts: TOP_UP_ATTEMPTS,
      },
    })
  }
}
2
