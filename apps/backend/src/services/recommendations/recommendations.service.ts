import {
  AiUsageEventType,
  CreateRecommendationSessionResponseType,
  MediaDetailsType,
  MediaTypeEnum,
  RecommendationItemType,
  RecommendationLimitType,
  RecommendationResponseType,
} from "@movie-tracker/types"
import { getMillisecondsFromMins } from "@movie-tracker/utils"
import { Inject, Injectable } from "@nestjs/common"
import { LockAcquisitionError } from "redlock-universal"
import {
  MediaRatingRepositoryInterface,
  MediaRatingRepositorySymbol,
} from "@/repositories/mediaRating/MediaRatingRepositoryInterface"
import {
  RecommendationRepositoryInterface,
  RecommendationRepositorySymbol,
} from "@/repositories/recommendation/RecommendationRepositoryInterface"
import {
  RecommendationTokenUsageRepositoryInterface,
  RecommendationTokenUsageRepositorySymbol,
} from "@/repositories/recommendationTokenUsage/RecommendationTokenUsageRepositoryInterface"
import { MediaDetailsService } from "@/services/mediaDetails/mediaDetails.service"
import { AcceptRecommendationCandidatesFn } from "@/services/recommendationGenerator/dto/generateRecommendations.dto"
import { RecommendationGeneratorService } from "@/services/recommendationGenerator/recommendationGenerator.service"
import { RecommendationQuotaScope } from "@/services/recommendationQuota/recommendationQuota.constants"
import { RecommendationQuotaService } from "@/services/recommendationQuota/recommendationQuota.service"
import { RefreshRecommendationsArgsDto } from "@/services/recommendations/dto/generateRecommendations.dto"
import { RedlockService } from "@/services/redlock/redlock.service"
import { TmdbResolverService } from "@/services/tmdbResolver/tmdbResolver.service"
import { RecommendationSessionBusyError, RecommendationSessionNotFoundError } from "@/shared/errors/recommendation"
import { TmdbNotFoundError } from "@/shared/errors/tmdb"
import { mapTasksWithConcurrency } from "@/shared/utils/mapTasksWithConcurrency"
import { parseReleaseYear } from "@/shared/utils/parseReleaseYear"
import {
  combineAbortSignals,
  isRequestAbortedError,
  raceWithAbort,
  throwIfAborted,
} from "@/shared/utils/requestAbort"

const ENRICH_CONCURRENCY = 10
const TMDB_FALLBACK_YEAR_TOLERANCE = 2
const RECOMMENDATION_REFRESH_LOCK_TTL_MS = getMillisecondsFromMins(10)
const RECOMMENDATION_REFRESH_LOCK_RETRY_ATTEMPTS = 3
const RECOMMENDATION_REFRESH_LOCK_RETRY_DELAY_MS = 100

type EnrichedRecommendation = RecommendationItemType & { mediaDetails: MediaDetailsType }

function createTokenUsageAccumulator() {
  const byProviderAndModel = new Map<string, AiUsageEventType>()

  return {
    add(usage: AiUsageEventType) {
      if (
        usage.promptTokens === 0
        && usage.cachedTokens === 0
        && usage.completionTokens === 0
        && usage.totalTokens === 0
      ) {
        return
      }

      const key = `${usage.provider}:${usage.model}`
      const existing = byProviderAndModel.get(key)
      if (!existing) {
        byProviderAndModel.set(key, { ...usage })
        return
      }

      existing.promptTokens += usage.promptTokens
      existing.cachedTokens += usage.cachedTokens
      existing.completionTokens += usage.completionTokens
      existing.totalTokens += usage.totalTokens
    },
    getEntries(): AiUsageEventType[] {
      return Array.from(byProviderAndModel.values())
    },
  }
}

@Injectable()
export class RecommendationsService {
  constructor(
    @Inject(RecommendationRepositorySymbol)
    private readonly recommendationRepository: RecommendationRepositoryInterface,
    @Inject(RecommendationTokenUsageRepositorySymbol)
    private readonly recommendationTokenUsageRepository: RecommendationTokenUsageRepositoryInterface,
    @Inject(MediaRatingRepositorySymbol)
    private readonly mediaRatingRepository: MediaRatingRepositoryInterface,
    private readonly recommendationGeneratorService: RecommendationGeneratorService,
    private readonly recommendationQuotaService: RecommendationQuotaService,
    private readonly tmdbResolverService: TmdbResolverService,
    private readonly mediaDetailsService: MediaDetailsService,
    private readonly redlockService: RedlockService,
  ) {}

  async getLimit(args: {
    userId: string
    scope: RecommendationQuotaScope
  }): Promise<RecommendationLimitType> {
    return this.recommendationQuotaService.getLimit(args)
  }

  async createSession(args: {
    userId: string
  }): Promise<CreateRecommendationSessionResponseType> {
    const session = await this.recommendationRepository.createSession({
      userId: args.userId,
    })

    return {
      sessionId: session.id,
    }
  }

  async getSessionRecommendations(args: {
    sessionId: string
    userId: string
  }): Promise<RecommendationResponseType> {
    const session = await this.recommendationRepository.getSessionByIdAndUserId({
      sessionId: args.sessionId,
      userId: args.userId,
    })
    if (!session) {
      throw new RecommendationSessionNotFoundError({ sessionId: args.sessionId })
    }

    const storedRecommendations = await this.recommendationRepository.getRecommendationsBySessionId(
      session.id,
      args.userId,
    )

    return {
      sessionId: session.id,
      recommendations: storedRecommendations.map(item => ({
        title: item.title,
        releaseYear: item.releaseYear,
        mediaType: item.mediaType,
        reason: item.reason,
        mediaDetails: item.mediaDetails,
        ...(item.mediaRating ? { mediaRating: item.mediaRating } : {}),
      })),
    }
  }

  private getCanonicalMediaKey(args: { mediaType: MediaTypeEnum, mediaId: number }): string {
    return `${args.mediaType}:${args.mediaId}`
  }

  private buildExcludedMediaKeys(
    items: Array<{ mediaType: MediaTypeEnum, mediaId: number }>,
  ): Set<string> {
    return new Set(items.map(item => this.getCanonicalMediaKey(item)))
  }

  private async attachMediaRatings(args: {
    userId: string
    recommendations: EnrichedRecommendation[]
  }): Promise<RecommendationItemType[]> {
    if (!args.recommendations.length) {
      return args.recommendations
    }

    const mediaIds = Array.from(new Set(args.recommendations.map(item => item.mediaDetails.mediaId)))
    const ratings = await this.mediaRatingRepository.getByUserIdAndMediaIds({
      userId: args.userId,
      mediaIds,
    })
    const ratingByMediaKey = new Map((ratings ?? []).map(rating => [
      this.getCanonicalMediaKey({ mediaType: rating.mediaType, mediaId: rating.mediaId }),
      rating,
    ]))

    return args.recommendations.map((item) => {
      const mediaRating = ratingByMediaKey.get(this.getCanonicalMediaKey({
        mediaType: item.mediaType,
        mediaId: item.mediaDetails.mediaId,
      }))

      return mediaRating
        ? { ...item, mediaRating }
        : item
    })
  }

  private isLockAcquisitionError(error: unknown): boolean {
    if (error instanceof LockAcquisitionError) {
      return true
    }

    return error instanceof Error
      && (error.name === "LockAcquisitionError" || error.message.includes("is already held"))
  }

  private async findInTmdb(args: { title: string, year?: number, type: MediaTypeEnum }) {
    try {
      return await this.tmdbResolverService.findByTitleAndReleaseDate(args)
    }
    catch (error) {
      if (error instanceof TmdbNotFoundError) {
        return null
      }
      throw error
    }
  }

  private async resolveCandidate(recommendation: RecommendationItemType) {
    const exactMatch = await this.findInTmdb({
      title: recommendation.title,
      year: recommendation.releaseYear,
      type: recommendation.mediaType,
    })

    if (exactMatch) {
      return exactMatch
    }

    const fallbackMatch = await this.findInTmdb({
      title: recommendation.title,
      type: recommendation.mediaType,
    })

    if (!fallbackMatch) {
      return null
    }

    const resolvedYear = parseReleaseYear(fallbackMatch.releaseDate)
    if (
      resolvedYear !== undefined
      && Math.abs(resolvedYear - recommendation.releaseYear) > TMDB_FALLBACK_YEAR_TOLERANCE
    ) {
      return null
    }

    return fallbackMatch
  }

  private async enrichCandidate(args: {
    recommendation: RecommendationItemType
    mediaId: number
  }): Promise<EnrichedRecommendation | null> {
    const mediaDetails = await this.mediaDetailsService.createOrUpdate({
      mediaId: args.mediaId,
      mediaType: args.recommendation.mediaType,
      currentDetails: null,
      skipError: true,
    })

    if (!mediaDetails) {
      return null
    }

    return {
      ...args.recommendation,
      title: mediaDetails.en?.title || mediaDetails.ru?.title || args.recommendation.title,
      releaseYear: parseReleaseYear(mediaDetails.releaseDate) ?? args.recommendation.releaseYear,
      mediaDetails,
    }
  }

  private async resolveAndDeduplicateSlice(args: {
    slice: RecommendationItemType[]
    excludedMediaKeys: Set<string>
    signal?: AbortSignal
  }): Promise<{
    uniqueToEnrich: Array<{ recommendation: RecommendationItemType, mediaId: number }>
    rejected: RecommendationItemType[]
  }> {
    const resolvedSlice = await mapTasksWithConcurrency({
      items: args.slice,
      concurrency: ENRICH_CONCURRENCY,
      signal: args.signal,
      fn: async recommendation => ({
        recommendation,
        resolved: await raceWithAbort(this.resolveCandidate(recommendation), args.signal),
      }),
    })

    const uniqueToEnrich: Array<{ recommendation: RecommendationItemType, mediaId: number }> = []
    const rejected: RecommendationItemType[] = []

    for (const { recommendation, resolved } of resolvedSlice) {
      if (!resolved) {
        rejected.push(recommendation)
        continue
      }

      const mediaKey = this.getCanonicalMediaKey({
        mediaType: recommendation.mediaType,
        mediaId: resolved.id,
      })

      if (args.excludedMediaKeys.has(mediaKey)) {
        rejected.push(recommendation)
        continue
      }

      args.excludedMediaKeys.add(mediaKey)
      uniqueToEnrich.push({ recommendation, mediaId: resolved.id })
    }

    return { uniqueToEnrich, rejected }
  }

  private createAcceptCandidatesHandler(
    excludedMediaKeys: Set<string>,
    signal?: AbortSignal,
  ): AcceptRecommendationCandidatesFn<EnrichedRecommendation> {
    return async ({ candidates, neededCount }) => {
      const accepted: EnrichedRecommendation[] = []
      const rejected: RecommendationItemType[] = []
      let cursor = 0

      while (cursor < candidates.length && accepted.length < neededCount) {
        const remainingNeeded = neededCount - accepted.length
        const slice = candidates.slice(cursor, cursor + remainingNeeded)
        cursor += slice.length

        const resolved = await this.resolveAndDeduplicateSlice({ slice, excludedMediaKeys, signal })
        rejected.push(...resolved.rejected)

        if (!resolved.uniqueToEnrich.length) {
          continue
        }

        const enrichedSlice = await mapTasksWithConcurrency({
          items: resolved.uniqueToEnrich,
          concurrency: ENRICH_CONCURRENCY,
          signal,
          fn: item => raceWithAbort(this.enrichCandidate(item), signal),
        })

        enrichedSlice.forEach((enriched, index) => {
          if (enriched) {
            accepted.push(enriched)
          }
          else {
            rejected.push(resolved.uniqueToEnrich[index].recommendation)
          }
        })
      }

      return { accepted, rejected }
    }
  }

  private async recordTokenUsage(args: {
    userId: string
    sessionId: string
    usages: AiUsageEventType[]
  }): Promise<void> {
    if (!args.usages.length) {
      return
    }

    try {
      await this.recommendationTokenUsageRepository.createMany(args.usages.map(usage => ({
        userId: args.userId,
        sessionId: args.sessionId,
        provider: usage.provider,
        model: usage.model,
        promptTokens: usage.promptTokens,
        cachedTokens: usage.cachedTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
      })))
    }
    catch {
      // Ignore token usage persistence errors
    }
  }

  async refresh(args: RefreshRecommendationsArgsDto): Promise<RecommendationResponseType> {
    const session = await this.recommendationRepository.getSessionByIdAndUserId({
      sessionId: args.sessionId,
      userId: args.userId,
    })
    if (!session) {
      throw new RecommendationSessionNotFoundError({ sessionId: args.sessionId })
    }

    throwIfAborted(args.signal)

    const tokenUsageTracker = createTokenUsageAccumulator()

    try {
      return await this.redlockService.using(
        `recommendation-session:${args.sessionId}`,
        lockSignal => this.refreshWithoutLock(
          {
            ...args,
            signal: combineAbortSignals(args.signal, lockSignal),
          },
          tokenUsageTracker,
        ),
        {
          ttl: RECOMMENDATION_REFRESH_LOCK_TTL_MS,
          retryAttempts: RECOMMENDATION_REFRESH_LOCK_RETRY_ATTEMPTS,
          retryDelay: RECOMMENDATION_REFRESH_LOCK_RETRY_DELAY_MS,
        },
      )
    }
    catch (error) {
      if (args.signal?.aborted) {
        throwIfAborted(args.signal)
      }

      if (this.isLockAcquisitionError(error)) {
        throw new RecommendationSessionBusyError({
          sessionId: args.sessionId,
          cause: error,
        })
      }

      throw error
    }
    finally {
      await this.recordTokenUsage({
        userId: args.userId,
        sessionId: args.sessionId,
        usages: tokenUsageTracker.getEntries(),
      })
    }
  }

  private async refreshWithoutLock(
    args: RefreshRecommendationsArgsDto,
    tokenUsageTracker: ReturnType<typeof createTokenUsageAccumulator>,
  ): Promise<RecommendationResponseType> {
    throwIfAborted(args.signal)

    const scope = args.scope ?? "default"

    const recommendations = await this.recommendationQuotaService.withQuota(
      {
        userId: args.userId,
        scope,
        shouldRefund: error => !isRequestAbortedError(error),
      },
      async () => {
        const previousRecommendations = await this.recommendationRepository.getRecommendationsBySessionId(args.sessionId)
        const excludedMediaKeys = this.buildExcludedMediaKeys([
          ...(args.excludeMediaItems ?? []),
          ...previousRecommendations,
        ])

        const generatedRecommendations = await this.recommendationGeneratorService.generate({
          items: args.items,
          count: args.count,
          previousRecommendations,
          cacheKey: args.sessionId,
          signal: args.signal,
          acceptCandidates: this.createAcceptCandidatesHandler(excludedMediaKeys, args.signal),
          onUsage: usage => tokenUsageTracker.add(usage),
        })

        throwIfAborted(args.signal)

        await this.recommendationRepository.addRecommendations({
          sessionId: args.sessionId,
          recommendations: generatedRecommendations,
        })

        return generatedRecommendations
      },
    )

    const recommendationsWithRatings = await this.attachMediaRatings({
      userId: args.userId,
      recommendations,
    })

    return {
      sessionId: args.sessionId,
      recommendations: recommendationsWithRatings,
    }
  }
}
