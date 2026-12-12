import {
  MediaDetailsType,
  MediaListRecommendationsLimitType,
  MediaTypeEnum,
  RecommendationInputItemType,
  RecommendationItemType,
  RecommendationResponseType,
} from "@movie-tracker/types"
import { getMillisecondsFromMins } from "@movie-tracker/utils"
import { ThrottlerStorageRedisService } from "@nest-lab/throttler-storage-redis"
import { Inject, Injectable, Logger } from "@nestjs/common"
import { InjectThrottlerStorage } from "@nestjs/throttler"
import { LockAcquisitionError } from "redlock-universal"
import {
  RecommendationRepositoryInterface,
  RecommendationRepositorySymbol,
} from "@/repositories/recommendation/RecommendationRepositoryInterface"
import { DrizzleService } from "@/services/drizzle/drizzle.service"
import { MediaDetailsService } from "@/services/mediaDetails/mediaDetails.service"
import { AcceptRecommendationCandidatesFn } from "@/services/recommendationGenerator/dto/generateRecommendations.dto"
import { RecommendationGeneratorService } from "@/services/recommendationGenerator/recommendationGenerator.service"
import {
  RECOMMENDATION_LIMIT_SCOPES,
  RecommendationLimitScope,
} from "@/services/recommendations/recommendations.constants"
import { RedlockService } from "@/services/redlock/redlock.service"
import { TmdbResolverService } from "@/services/tmdbResolver/tmdbResolver.service"
import {
  RecommendationRateLimitExceededError,
  RecommendationSessionBusyError,
  RecommendationSessionNotFoundError,
} from "@/shared/errors/recommendation"
import { TmdbAmbiguousMatchError, TmdbNotFoundError } from "@/shared/errors/tmdb"
import { mapTasksWithConcurrency } from "@/shared/utils/mapTasksWithConcurrency"

const ENRICH_CONCURRENCY = 10
const TMDB_FALLBACK_YEAR_TOLERANCE = 2
const RECOMMENDATION_REFRESH_LOCK_TTL_MS = getMillisecondsFromMins(10)

const RESERVE_QUOTA_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local limit = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
if current >= limit then
  local pttl = redis.call('PTTL', KEYS[1])
  return {0, current, pttl}
end
local next = redis.call('INCR', KEYS[1])
if next == 1 then
  redis.call('PEXPIRE', KEYS[1], ttl)
end
local pttl = redis.call('PTTL', KEYS[1])
if pttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ttl)
  pttl = ttl
end
return {1, next, pttl}
`

const REFUND_QUOTA_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current <= 1 then
  redis.call('DEL', KEYS[1])
  return 0
end
return redis.call('DECR', KEYS[1])
`

type EnrichedRecommendation = RecommendationItemType & { mediaDetails: MediaDetailsType }

export interface RecommendationQuotaPolicy {
  limit: number
  ttl: number
}

export interface CreateRecommendationsArgs {
  userId: string
  items: RecommendationInputItemType[]
  count: number
  scope?: RecommendationLimitScope
  excludeMediaKeys?: Iterable<string>
}

export interface RefreshRecommendationsArgs extends CreateRecommendationsArgs {
  sessionId: string
}

@Injectable()
export class RecommendationsService {
  private readonly logger = new Logger(RecommendationsService.name)

  constructor(
    @Inject(RecommendationRepositorySymbol)
    private readonly recommendationRepository: RecommendationRepositoryInterface,
    private readonly recommendationGeneratorService: RecommendationGeneratorService,
    private readonly tmdbResolverService: TmdbResolverService,
    private readonly mediaDetailsService: MediaDetailsService,
    private readonly drizzleService: DrizzleService,
    private readonly redlockService: RedlockService,
    @InjectThrottlerStorage()
    private readonly throttlerStorage: ThrottlerStorageRedisService,
  ) {}

  private buildQuotaKey(args: { userId: string, scope: RecommendationLimitScope }): string {
    const keyPrefix = this.throttlerStorage.redis.options.keyPrefix ?? ""
    return `${keyPrefix}recommendations:limit:${args.scope}:${args.userId}`
  }

  private async resolveQuotaPolicy(args: {
    userId: string
    scope: RecommendationLimitScope
  }): Promise<RecommendationQuotaPolicy> {
    const scopeConfig = RECOMMENDATION_LIMIT_SCOPES[args.scope]
    return {
      limit: scopeConfig.limit,
      ttl: scopeConfig.ttl,
    }
  }

  private async reserveQuota(args: {
    userId: string
    scope: RecommendationLimitScope
  }): Promise<void> {
    const policy = await this.resolveQuotaPolicy(args)
    const key = this.buildQuotaKey(args)
    const [allowed, , rawPttl] = await this.throttlerStorage.redis.call(
      "EVAL",
      RESERVE_QUOTA_LUA,
      "1",
      key,
      String(policy.limit),
      String(policy.ttl),
    ) as [number, number, number]

    if (!allowed) {
      const pttl = Number(rawPttl)
      const resetIn = pttl > 0 ? pttl : policy.ttl
      throw new RecommendationRateLimitExceededError({
        userId: args.userId,
        scope: args.scope,
        limit: policy.limit,
        resetAt: new Date(Date.now() + resetIn).toISOString(),
      })
    }
  }

  private async refundQuota(args: {
    userId: string
    scope: RecommendationLimitScope
  }): Promise<void> {
    try {
      const key = this.buildQuotaKey(args)
      await this.throttlerStorage.redis.call("EVAL", REFUND_QUOTA_LUA, "1", key)
    }
    catch (error) {
      this.logger.warn({
        err: error,
        userId: args.userId,
        scope: args.scope,
      }, "Failed to refund recommendation quota after error")
    }
  }

  private async withQuota<T>(
    args: { userId: string, scope: RecommendationLimitScope },
    fn: () => Promise<T>,
  ): Promise<T> {
    await this.reserveQuota(args)

    try {
      return await fn()
    }
    catch (error) {
      await this.refundQuota(args)
      throw error
    }
  }

  async getLimit(args: {
    userId: string
    scope: RecommendationLimitScope
  }): Promise<MediaListRecommendationsLimitType> {
    const policy = await this.resolveQuotaPolicy(args)
    const key = this.buildQuotaKey(args)
    const redis = this.throttlerStorage.redis
    const [rawHits, rawTtl] = await Promise.all([
      redis.call("GET", key),
      redis.call("PTTL", key),
    ])

    const hits = Math.max(0, Number(rawHits ?? 0))
    const remaining = Math.max(0, policy.limit - hits)
    const ttl = Number(rawTtl)
    const resetIn = ttl > 0 ? ttl : policy.ttl

    return {
      limit: policy.limit,
      remaining,
      resetAt: new Date(Date.now() + resetIn).toISOString(),
    }
  }

  private getCanonicalMediaKey(args: { mediaType: MediaTypeEnum, mediaId: number }): string {
    return `${args.mediaType}:${args.mediaId}`
  }

  private parseReleaseYear(releaseDate?: string): number | undefined {
    if (!releaseDate) {
      return undefined
    }

    const parsed = Number(releaseDate.slice(0, 4))
    return Number.isInteger(parsed) && parsed >= 1874 ? parsed : undefined
  }

  private isLockAcquisitionError(error: unknown): boolean {
    if (error instanceof LockAcquisitionError) {
      return true
    }

    return error instanceof Error
      && (error.name === "LockAcquisitionError" || error.message.includes("is already held"))
  }

  private async resolveCandidate(recommendation: RecommendationItemType) {
    try {
      return await this.tmdbResolverService.findByTitleAndReleaseDate({
        title: recommendation.title,
        year: recommendation.releaseYear,
        type: recommendation.mediaType,
      })
    }
    catch (error) {
      if (!(error instanceof TmdbNotFoundError)) {
        if (error instanceof TmdbAmbiguousMatchError) {
          this.logger.warn({
            title: recommendation.title,
            releaseYear: recommendation.releaseYear,
            mediaType: recommendation.mediaType,
          }, "Rejected recommendation due to ambiguous TMDB match")
          return null
        }
        throw error
      }
    }

    try {
      const fallback = await this.tmdbResolverService.findByTitleAndReleaseDate({
        title: recommendation.title,
        type: recommendation.mediaType,
      })
      const resolvedYear = this.parseReleaseYear(fallback.releaseDate)

      if (
        resolvedYear !== undefined
        && Math.abs(resolvedYear - recommendation.releaseYear) > TMDB_FALLBACK_YEAR_TOLERANCE
      ) {
        this.logger.warn({
          title: recommendation.title,
          expectedYear: recommendation.releaseYear,
          resolvedYear,
          mediaId: fallback.id,
          mediaType: recommendation.mediaType,
        }, "Rejected TMDB fallback match due to release year mismatch")
        return null
      }

      return fallback
    }
    catch (error) {
      if (error instanceof TmdbNotFoundError || error instanceof TmdbAmbiguousMatchError) {
        this.logger.warn({
          title: recommendation.title,
          releaseYear: recommendation.releaseYear,
          mediaType: recommendation.mediaType,
        }, "Rejected recommendation because it could not be resolved in TMDB")
        return null
      }

      throw error
    }
  }

  private createAcceptCandidatesHandler(
    excludedMediaKeys: Set<string>,
  ): AcceptRecommendationCandidatesFn<EnrichedRecommendation> {
    return async ({ candidates, neededCount }) => {
      const accepted: EnrichedRecommendation[] = []
      const rejected: RecommendationItemType[] = []
      let cursor = 0

      while (cursor < candidates.length && accepted.length < neededCount) {
        const remainingNeeded = neededCount - accepted.length
        const slice = candidates.slice(cursor, cursor + remainingNeeded)
        cursor += slice.length

        const resolvedSlice = await mapTasksWithConcurrency({
          items: slice,
          concurrency: ENRICH_CONCURRENCY,
          fn: async recommendation => ({
            recommendation,
            resolved: await this.resolveCandidate(recommendation),
          }),
        })

        const uniqueToEnrich: Array<{
          recommendation: RecommendationItemType
          mediaId: number
        }> = []

        for (const { recommendation, resolved } of resolvedSlice) {
          if (!resolved) {
            rejected.push(recommendation)
            continue
          }

          const mediaKey = this.getCanonicalMediaKey({
            mediaType: recommendation.mediaType,
            mediaId: resolved.id,
          })

          if (excludedMediaKeys.has(mediaKey)) {
            this.logger.warn({
              title: recommendation.title,
              mediaType: recommendation.mediaType,
              mediaId: resolved.id,
            }, "Rejected duplicate or excluded recommendation after TMDB resolution")
            rejected.push(recommendation)
            continue
          }

          excludedMediaKeys.add(mediaKey)
          uniqueToEnrich.push({ recommendation, mediaId: resolved.id })
        }

        if (!uniqueToEnrich.length) {
          continue
        }

        const enrichedSlice = await mapTasksWithConcurrency({
          items: uniqueToEnrich,
          concurrency: ENRICH_CONCURRENCY,
          fn: async ({ recommendation, mediaId }): Promise<EnrichedRecommendation | null> => {
            const mediaDetails = await this.mediaDetailsService.createOrUpdate({
              mediaId,
              mediaType: recommendation.mediaType,
              currentDetails: null,
              skipError: true,
            })

            if (!mediaDetails) {
              this.logger.warn({
                title: recommendation.title,
                mediaType: recommendation.mediaType,
                mediaId,
              }, "Rejected recommendation because media details could not be loaded")
              return null
            }

            const canonicalTitle = mediaDetails.en?.title || mediaDetails.ru?.title || recommendation.title
            const canonicalReleaseYear = this.parseReleaseYear(mediaDetails.releaseDate) ?? recommendation.releaseYear

            return {
              ...recommendation,
              title: canonicalTitle,
              releaseYear: canonicalReleaseYear,
              mediaDetails,
            }
          },
        })

        enrichedSlice.forEach((enriched, index) => {
          if (enriched) {
            accepted.push(enriched)
          }
          else {
            rejected.push(uniqueToEnrich[index].recommendation)
          }
        })
      }

      return { accepted, rejected }
    }
  }

  private toResponseItem(recommendation: EnrichedRecommendation): RecommendationItemType {
    return {
      title: recommendation.title,
      releaseYear: recommendation.releaseYear,
      mediaType: recommendation.mediaType,
      reason: recommendation.reason,
      mediaDetails: recommendation.mediaDetails,
    }
  }

  async create(args: CreateRecommendationsArgs): Promise<RecommendationResponseType> {
    const scope = args.scope ?? "default"

    return this.withQuota({ userId: args.userId, scope }, async () => {
      const excludedMediaKeys = new Set(args.excludeMediaKeys ?? [])
      const recommendations = await this.recommendationGeneratorService.generate({
        items: args.items,
        count: args.count,
        acceptCandidates: this.createAcceptCandidatesHandler(excludedMediaKeys),
      })

      const session = await this.drizzleService.runInTransaction(async () => {
        const createdSession = await this.recommendationRepository.createSession({ userId: args.userId })
        await this.recommendationRepository.addRecommendations({
          sessionId: createdSession.id,
          recommendations,
        })
        return createdSession
      })

      return {
        sessionId: session.id,
        recommendations: recommendations.map(item => this.toResponseItem(item)),
      }
    })
  }

  async refresh(args: RefreshRecommendationsArgs): Promise<RecommendationResponseType> {
    try {
      return await this.redlockService.using(
        `recommendation-session:${args.sessionId}`,
        () => this.refreshWithoutLock(args),
        {
          ttl: RECOMMENDATION_REFRESH_LOCK_TTL_MS,
          retryAttempts: 0,
        },
      )
    }
    catch (error) {
      if (this.isLockAcquisitionError(error)) {
        throw new RecommendationSessionBusyError({
          sessionId: args.sessionId,
          cause: error,
        })
      }

      throw error
    }
  }

  private async refreshWithoutLock(args: RefreshRecommendationsArgs): Promise<RecommendationResponseType> {
    const session = await this.recommendationRepository.getSessionByIdAndUserId({
      sessionId: args.sessionId,
      userId: args.userId,
    })
    if (!session) {
      throw new RecommendationSessionNotFoundError({ sessionId: args.sessionId })
    }

    const scope = args.scope ?? "default"

    return this.withQuota({ userId: args.userId, scope }, async () => {
      const previousRecommendations = await this.recommendationRepository.getRecommendationsBySessionId(args.sessionId)
      const excludedMediaKeys = new Set(args.excludeMediaKeys ?? [])
      for (const previous of previousRecommendations) {
        excludedMediaKeys.add(this.getCanonicalMediaKey({
          mediaType: previous.mediaType,
          mediaId: previous.mediaId,
        }))
      }

      const recommendations = await this.recommendationGeneratorService.generate({
        items: args.items,
        count: args.count,
        previousRecommendations,
        cacheKey: args.sessionId,
        acceptCandidates: this.createAcceptCandidatesHandler(excludedMediaKeys),
      })

      await this.recommendationRepository.addRecommendations({
        sessionId: args.sessionId,
        recommendations,
      })

      return {
        sessionId: args.sessionId,
        recommendations: recommendations.map(item => this.toResponseItem(item)),
      }
    })
  }
}
