/* eslint-disable test/no-import-node-test -- Uses the existing Node/ts-node tooling without adding a test framework. */
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  AiProviderEnum,
  AiUsageEventType,
  MediaDetailsType,
  MediaRatingType,
  MediaTypeEnum,
  OpenCodeGoModelEnum,
  RecommendationItemType,
} from "@movie-tracker/types"
import { LockAcquisitionError } from "redlock-universal"
import { MediaRatingRepositoryInterface } from "@/repositories/mediaRating/MediaRatingRepositoryInterface"
import { RecommendationRepositoryInterface } from "@/repositories/recommendation/RecommendationRepositoryInterface"
import {
  CreateRecommendationTokenUsageArgs,
  RecommendationTokenUsageRepositoryInterface,
} from "@/repositories/recommendationTokenUsage/RecommendationTokenUsageRepositoryInterface"
import { GenerateRecommendationsArgsDto } from "@/services/recommendationGenerator/dto/generateRecommendations.dto"
import { RecommendationGeneratorService } from "@/services/recommendationGenerator/recommendationGenerator.service"
import { RecommendationQuotaScope } from "@/services/recommendationQuota/recommendationQuota.constants"
import { RecommendationQuotaService } from "@/services/recommendationQuota/recommendationQuota.service"
import { RecommendationsService } from "@/services/recommendations/recommendations.service"
import {
  RecommendationRateLimitExceededError,
  RecommendationSessionBusyError,
  RecommendationSessionNotFoundError,
} from "@/shared/errors/recommendation"
import { TmdbNotFoundError } from "@/shared/errors/tmdb"

const userId = "7e390f1e-b40d-4d0c-938f-cde5137ea995"
const sessionId = "f706fb7d-53ea-4b6a-a541-92d19ab5de30"
const baseItems = [{ title: "Fight Club", mediaType: MediaTypeEnum.MOVIE }]

function makeRecommendation(overrides: Partial<RecommendationItemType> = {}): RecommendationItemType {
  return {
    title: "Dark",
    releaseYear: 2017,
    mediaType: MediaTypeEnum.TV,
    reason: "Complex mystery and unconventional storytelling.",
    ...overrides,
  }
}

function makeMediaDetails(args: { id?: string, mediaId: number, mediaType: MediaTypeEnum, title: string, releaseDate: string }) {
  return {
    id: args.id ?? `details-${args.mediaId}`,
    mediaId: args.mediaId,
    mediaType: args.mediaType,
    releaseDate: args.releaseDate,
    en: { title: args.title, originalTitle: args.title },
    ru: { title: args.title, originalTitle: args.title },
  } as MediaDetailsType
}

function createHarness(options: {
  repositoryOverrides?: Partial<RecommendationRepositoryInterface>
  tokenUsageRepositoryOverrides?: Partial<RecommendationTokenUsageRepositoryInterface>
  mediaRatings?: MediaRatingType[]
  mediaRatingsFn?: () => Promise<MediaRatingType[]>
  candidates?: RecommendationItemType[]
  usageEvents?: AiUsageEventType[]
  resolveFn?: (args: { title: string, year?: number, type: "movie" | "tv" }) => Promise<{ id: number, type: "movie" | "tv", releaseDate?: string }>
  detailsFn?: (args: { mediaId: number, mediaType: MediaTypeEnum }) => Promise<MediaDetailsType | null>
  redlockFn?: (key: string, fn: () => Promise<unknown>, opts?: unknown) => Promise<unknown>
  quotaFn?: <T>(args: { userId: string, scope: RecommendationQuotaScope }, fn: () => Promise<T>) => Promise<T>
} = {}) {
  const repositoryCalls = {
    createSession: 0,
    addRecommendations: 0,
  }
  const repository: RecommendationRepositoryInterface = {
    createSession: async (args) => {
      repositoryCalls.createSession++
      return { id: sessionId, userId: args.userId, createdAt: new Date(), updatedAt: new Date() }
    },
    getSessionByIdAndUserId: async () => ({ id: sessionId, userId, createdAt: new Date(), updatedAt: new Date() }),
    getRecommendationsBySessionId: async () => [],
    addRecommendations: async () => {
      repositoryCalls.addRecommendations++
    },
    ...options.repositoryOverrides,
  }

  const savedTokenUsages: CreateRecommendationTokenUsageArgs[][] = []
  const tokenUsageRepository: RecommendationTokenUsageRepositoryInterface = {
    createMany: async (records) => {
      savedTokenUsages.push(records)
    },
    ...options.tokenUsageRepositoryOverrides,
  }

  const defaultCandidates = options.candidates ?? [makeRecommendation()]
  let lastGeneratorArgs: GenerateRecommendationsArgsDto<unknown> | undefined
  const generator = {
    generate: async <T>(args: GenerateRecommendationsArgsDto<T>) => {
      lastGeneratorArgs = args as GenerateRecommendationsArgsDto<unknown>
      for (const usage of options.usageEvents ?? []) {
        args.onUsage?.(usage)
      }
      if (args.acceptCandidates) {
        const result = await args.acceptCandidates({
          candidates: defaultCandidates,
          neededCount: args.count,
        })
        return result.accepted
      }
      return defaultCandidates.slice(0, args.count) as unknown as T[]
    },
  }

  const quotaCalls: Array<{ userId: string, scope: RecommendationQuotaScope }> = []
  const getLimitCalls: Array<{ userId: string, scope: RecommendationQuotaScope }> = []
  const quotaService = {
    withQuota: async <T>(args: { userId: string, scope: RecommendationQuotaScope }, fn: () => Promise<T>) => {
      quotaCalls.push(args)
      if (options.quotaFn) {
        return options.quotaFn(args, fn)
      }
      return fn()
    },
    getLimit: async (args: { userId: string, scope: RecommendationQuotaScope }) => {
      getLimitCalls.push(args)
      return { limit: 5, remaining: 4, resetAt: "2026-12-12T16:15:00.000Z" }
    },
  }

  const resolutionCalls: Array<{ title: string, year?: number, type: "movie" | "tv" }> = []
  const detailsCalls: Array<{ mediaId: number, mediaType: MediaTypeEnum, currentDetails: unknown, skipError: boolean }> = []
  const defaultDetails = makeMediaDetails({
    id: "details-id",
    mediaId: 123,
    mediaType: MediaTypeEnum.TV,
    title: "Dark",
    releaseDate: "2017-12-01",
  })

  const tmdbResolver = {
    findByTitleAndReleaseDate: async (args: { title: string, year?: number, type: "movie" | "tv" }) => {
      resolutionCalls.push(args)
      if (options.resolveFn) {
        return options.resolveFn(args)
      }
      return { id: 123, type: args.type, releaseDate: "2017-12-01" }
    },
  }

  const mediaDetailsService = {
    createOrUpdate: async (args: { mediaId: number, mediaType: MediaTypeEnum, currentDetails: unknown, skipError: boolean }) => {
      detailsCalls.push(args)
      if (options.detailsFn) {
        return options.detailsFn(args)
      }
      return defaultDetails
    },
  }

  const mediaRatingRepository = {
    getByUserIdAndMediaIds: async () => (options.mediaRatingsFn ? options.mediaRatingsFn() : (options.mediaRatings ?? [])),
  } as unknown as MediaRatingRepositoryInterface

  const redlock = {
    using: options.redlockFn ?? (async (_key: string, fn: () => Promise<unknown>) => fn()),
  }

  const service = new RecommendationsService(
    repository,
    tokenUsageRepository,
    mediaRatingRepository,
    generator as unknown as RecommendationGeneratorService,
    quotaService as unknown as RecommendationQuotaService,
    tmdbResolver as never,
    mediaDetailsService as never,
    redlock as never,
  )

  return {
    service,
    repositoryCalls,
    savedTokenUsages,
    generator,
    defaultDetails,
    resolutionCalls,
    detailsCalls,
    quotaCalls,
    getLimitCalls,
    getLastGeneratorArgs: () => lastGeneratorArgs,
  }
}

describe("RecommendationsService", () => {
  it("reuses sessionId as cacheKey, enriches recommendations, wraps in quota, and saves the batch", async () => {
    const { service, repositoryCalls, defaultDetails, resolutionCalls, detailsCalls, quotaCalls, getLastGeneratorArgs } = createHarness()

    const result = await service.refresh({ sessionId, userId, items: baseItems, count: 1, scope: "media-list" })

    assert.equal(result.sessionId, sessionId)
    assert.equal(getLastGeneratorArgs()?.cacheKey, sessionId)
    assert.deepEqual(result.recommendations, [{ ...makeRecommendation(), mediaDetails: defaultDetails }])
    assert.deepEqual(quotaCalls, [{ userId, scope: "media-list" }])
    assert.deepEqual(resolutionCalls, [{ title: "Dark", year: 2017, type: MediaTypeEnum.TV }])
    assert.deepEqual(detailsCalls, [{
      mediaId: 123,
      mediaType: MediaTypeEnum.TV,
      currentDetails: null,
      skipError: true,
    }])
    assert.equal(repositoryCalls.createSession, 0)
    assert.equal(repositoryCalls.addRecommendations, 1)
  })

  it("delegates getLimit to RecommendationQuotaService", async () => {
    const { service, getLimitCalls } = createHarness()

    const result = await service.getLimit({ userId, scope: "media-list" })

    assert.deepEqual(getLimitCalls, [{ userId, scope: "media-list" }])
    assert.equal(result.limit, 5)
    assert.equal(result.remaining, 4)
  })

  it("retries TMDB resolution without year when the fallback match is within release year tolerance", async () => {
    const { service, defaultDetails, resolutionCalls } = createHarness({
      resolveFn: async (args) => {
        if (args.year !== undefined) {
          throw new TmdbNotFoundError()
        }
        return { id: 123, type: args.type, releaseDate: "2018-01-15" }
      },
    })

    const result = await service.refresh({ sessionId, userId, items: baseItems, count: 1 })

    assert.equal(result.recommendations[0]?.mediaDetails, defaultDetails)
    assert.deepEqual(resolutionCalls, [
      { title: "Dark", year: 2017, type: MediaTypeEnum.TV },
      { title: "Dark", type: MediaTypeEnum.TV },
    ])
  })

  it("rejects TMDB fallback match when release year differs too much and picks backup candidate", async () => {
    const backupDetails = makeMediaDetails({
      mediaId: 456,
      mediaType: MediaTypeEnum.MOVIE,
      title: "Parasite",
      releaseDate: "2019-05-30",
    })
    const { service } = createHarness({
      candidates: [
        makeRecommendation({ title: "Suspira", releaseYear: 2018, mediaType: MediaTypeEnum.MOVIE }),
        makeRecommendation({ title: "Parasite", releaseYear: 2019, mediaType: MediaTypeEnum.MOVIE }),
      ],
      resolveFn: async (args) => {
        if (args.title === "Suspira" && args.year !== undefined) {
          throw new TmdbNotFoundError()
        }
        if (args.title === "Suspira") {
          return { id: 999, type: "movie", releaseDate: "1977-02-01" }
        }
        return { id: 456, type: "movie", releaseDate: "2019-05-30" }
      },
      detailsFn: async () => backupDetails,
    })

    const result = await service.refresh({ sessionId, userId, items: baseItems, count: 1 })

    assert.equal(result.recommendations.length, 1)
    assert.equal(result.recommendations[0]?.title, "Parasite")
    assert.equal(result.recommendations[0]?.mediaDetails?.mediaId, 456)
  })

  it("falls back to backup candidates when a TMDB lookup returns TmdbNotFoundError", async () => {
    const backupDetails = makeMediaDetails({
      mediaId: 777,
      mediaType: MediaTypeEnum.MOVIE,
      title: "Arrival",
      releaseDate: "2016-11-11",
    })
    const { service } = createHarness({
      candidates: [
        makeRecommendation({ title: "Nonexistent Movie", releaseYear: 2024, mediaType: MediaTypeEnum.MOVIE }),
        makeRecommendation({ title: "Arrival", releaseYear: 2016, mediaType: MediaTypeEnum.MOVIE }),
      ],
      resolveFn: async (args) => {
        if (args.title === "Nonexistent Movie") {
          throw new TmdbNotFoundError()
        }
        return { id: 777, type: "movie", releaseDate: "2016-11-11" }
      },
      detailsFn: async () => backupDetails,
    })

    const result = await service.refresh({ sessionId, userId, items: baseItems, count: 1 })

    assert.equal(result.recommendations.length, 1)
    assert.equal(result.recommendations[0]?.title, "Arrival")
  })

  it("deduplicates different AI titles that resolve to the same TMDB mediaId and excludes source mediaKeys", async () => {
    const detailsById = new Map<number, MediaDetailsType>([
      [10, makeMediaDetails({ mediaId: 10, mediaType: MediaTypeEnum.MOVIE, title: "Intouchables", releaseDate: "2011-11-02" })],
      [20, makeMediaDetails({ mediaId: 20, mediaType: MediaTypeEnum.MOVIE, title: "Oldboy", releaseDate: "2003-11-21" })],
    ])
    const { service, detailsCalls } = createHarness({
      candidates: [
        makeRecommendation({ title: "Already In List", releaseYear: 1999, mediaType: MediaTypeEnum.MOVIE }),
        makeRecommendation({ title: "Intouchables", releaseYear: 2011, mediaType: MediaTypeEnum.MOVIE }),
        makeRecommendation({ title: "The Intouchables", releaseYear: 2011, mediaType: MediaTypeEnum.MOVIE }),
        makeRecommendation({ title: "Oldboy", releaseYear: 2003, mediaType: MediaTypeEnum.MOVIE }),
      ],
      resolveFn: async (args) => {
        if (args.title === "Already In List") {
          return { id: 550, type: "movie", releaseDate: "1999-10-15" }
        }
        if (args.title.includes("Intouchables")) {
          return { id: 10, type: "movie", releaseDate: "2011-11-02" }
        }
        return { id: 20, type: "movie", releaseDate: "2003-11-21" }
      },
      detailsFn: async args => detailsById.get(args.mediaId) ?? null,
    })

    const result = await service.refresh({
      sessionId,
      userId,
      items: baseItems,
      count: 2,
      excludeMediaItems: [{ mediaId: 550, mediaType: MediaTypeEnum.MOVIE }],
    })

    assert.deepEqual(result.recommendations.map(item => item.mediaDetails?.mediaId), [10, 20])
    assert.deepEqual(detailsCalls.map(call => call.mediaId), [10, 20])
  })

  it("passes stored history and sessionId cacheKey to generation, excludes previous mediaIds, and appends a refreshed batch", async () => {
    const previousRecommendation = {
      ...makeRecommendation({ title: "Old Dark", releaseYear: 2017 }),
      id: "8598f1af-07f2-4bfa-8be2-37f8a2c42250",
      sessionId,
      mediaId: 123,
      mediaDetailsId: "details-123",
      createdAt: new Date(),
    }
    const newDetails = makeMediaDetails({
      mediaId: 999,
      mediaType: MediaTypeEnum.TV,
      title: "Severance",
      releaseDate: "2022-02-18",
    })
    const { service, repositoryCalls, getLastGeneratorArgs } = createHarness({
      repositoryOverrides: {
        getRecommendationsBySessionId: async () => [previousRecommendation],
      },
      candidates: [
        makeRecommendation({ title: "Dark (Duplicate by ID)", releaseYear: 2018 }),
        makeRecommendation({ title: "Severance", releaseYear: 2022 }),
      ],
      resolveFn: async (args) => {
        if (args.title.includes("Dark")) {
          return { id: 123, type: "tv", releaseDate: "2017-12-01" }
        }
        return { id: 999, type: "tv", releaseDate: "2022-02-18" }
      },
      detailsFn: async () => newDetails,
    })

    const result = await service.refresh({ sessionId, userId, items: baseItems, count: 1 })

    assert.equal(result.sessionId, sessionId)
    assert.equal(getLastGeneratorArgs()?.cacheKey, sessionId)
    assert.deepEqual(getLastGeneratorArgs()?.previousRecommendations, [previousRecommendation])
    assert.deepEqual(result.recommendations.map(item => item.mediaDetails?.mediaId), [999])
    assert.equal(repositoryCalls.addRecommendations, 1)
  })

  it("throws RecommendationSessionBusyError when the session refresh lock is already held", async () => {
    const { service } = createHarness({
      redlockFn: async () => {
        throw new LockAcquisitionError(`recommendation-session:${sessionId}`, 1)
      },
    })

    await assert.rejects(
      service.refresh({ sessionId, userId, items: baseItems, count: 1 }),
      RecommendationSessionBusyError,
    )
  })

  it("does not acquire lock, generate recommendations, or reserve quota for a missing or foreign session", async () => {
    let generated = false
    let lockAcquired = false
    const { service, generator, quotaCalls } = createHarness({
      repositoryOverrides: {
        getSessionByIdAndUserId: async () => undefined,
      },
      redlockFn: async () => {
        lockAcquired = true
        throw new LockAcquisitionError(`recommendation-session:${sessionId}`, 1)
      },
    })
    generator.generate = async () => {
      generated = true
      return []
    }

    await assert.rejects(
      service.refresh({ sessionId, userId, items: baseItems, count: 1, scope: "media-list" }),
      RecommendationSessionNotFoundError,
    )
    assert.equal(lockAcquired, false)
    assert.equal(generated, false)
    assert.equal(quotaCalls.length, 0)
  })

  it("does not refund quota when attaching media ratings fails after recommendations are saved", async () => {
    let quotaCallbackThrew = false
    const { service, repositoryCalls } = createHarness({
      mediaRatingsFn: async () => {
        throw new Error("Ratings lookup failed")
      },
      quotaFn: async (_args, fn) => {
        try {
          return await fn()
        }
        catch (error) {
          quotaCallbackThrew = true
          throw error
        }
      },
    })

    await assert.rejects(
      service.refresh({ sessionId, userId, items: baseItems, count: 1, scope: "media-list" }),
      /Ratings lookup failed/,
    )
    assert.equal(repositoryCalls.addRecommendations, 1)
    assert.equal(quotaCallbackThrew, false)
  })

  it("propagates quota exceeded error without calling generation", async () => {
    let generated = false
    const { service, generator } = createHarness({
      quotaFn: async (args) => {
        throw new RecommendationRateLimitExceededError({
          userId: args.userId,
          scope: args.scope,
          limit: 5,
          resetAt: "2026-12-12T16:15:00.000Z",
        })
      },
    })
    generator.generate = async () => {
      generated = true
      return []
    }

    await assert.rejects(
      service.refresh({ sessionId, userId, items: baseItems, count: 1, scope: "media-list" }),
      RecommendationRateLimitExceededError,
    )
    assert.equal(generated, false)
  })

  it("does not save recommendations on failure and still records spent tokens", async () => {
    const { service, repositoryCalls, savedTokenUsages, generator } = createHarness()
    generator.generate = async (args) => {
      args.onUsage?.({
        provider: AiProviderEnum.OPENCODE_GO,
        model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
        promptTokens: 400,
        cachedTokens: 100,
        completionTokens: 250,
        totalTokens: 650,
      })
      throw new Error("Provider failed")
    }

    await assert.rejects(service.refresh({ sessionId, userId, items: baseItems, count: 1 }), /Provider failed/)
    assert.equal(repositoryCalls.createSession, 0)
    assert.equal(repositoryCalls.addRecommendations, 0)
    assert.deepEqual(savedTokenUsages, [[{
      userId,
      sessionId,
      provider: AiProviderEnum.OPENCODE_GO,
      model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
      promptTokens: 400,
      cachedTokens: 100,
      completionTokens: 250,
      totalTokens: 650,
    }]])
  })

  it("creates an empty recommendation session without consuming quota", async () => {
    const { service, repositoryCalls, quotaCalls } = createHarness()

    const result = await service.createSession({ userId })

    assert.deepEqual(result, { sessionId })
    assert.equal(repositoryCalls.createSession, 1)
    assert.equal(quotaCalls.length, 0)
  })

  it("returns stored recommendations with user ratings for an existing user session", async () => {
    const storedDetails = makeMediaDetails({
      mediaId: 123,
      mediaType: MediaTypeEnum.TV,
      title: "Dark",
      releaseDate: "2017-12-01",
    })
    const storedRating: MediaRatingType = {
      id: "rating-1",
      userId,
      mediaId: 123,
      mediaType: MediaTypeEnum.TV,
      rating: 9,
      mediaDetailsId: storedDetails.id,
      createdAt: new Date("2026-12-10T10:00:00.000Z"),
      updatedAt: new Date("2026-12-10T10:00:00.000Z"),
    }
    let receivedUserId: string | undefined
    const { service } = createHarness({
      repositoryOverrides: {
        getRecommendationsBySessionId: async (_sessionId, targetUserId) => {
          receivedUserId = targetUserId
          return [{
            id: "rec-1",
            sessionId,
            mediaId: 123,
            mediaDetailsId: storedDetails.id,
            mediaType: MediaTypeEnum.TV,
            title: "Dark",
            releaseYear: 2017,
            reason: "Complex mystery and unconventional storytelling.",
            mediaDetails: storedDetails,
            mediaRating: storedRating,
            createdAt: new Date("2026-12-12T10:00:00.000Z"),
          }]
        },
      },
    })

    const result = await service.getSessionRecommendations({ sessionId, userId })

    assert.equal(receivedUserId, userId)
    assert.deepEqual(result, {
      sessionId,
      recommendations: [{
        title: "Dark",
        releaseYear: 2017,
        mediaType: MediaTypeEnum.TV,
        reason: "Complex mystery and unconventional storytelling.",
        mediaDetails: storedDetails,
        mediaRating: storedRating,
      }],
    })
  })

  it("attaches existing user ratings to newly generated recommendations", async () => {
    const existingRating: MediaRatingType = {
      id: "rating-2",
      userId,
      mediaId: 123,
      mediaType: MediaTypeEnum.TV,
      rating: 8,
      mediaDetailsId: "details-id",
      createdAt: new Date("2026-12-10T10:00:00.000Z"),
      updatedAt: new Date("2026-12-10T10:00:00.000Z"),
    }
    const { service } = createHarness({
      mediaRatings: [existingRating],
    })

    const result = await service.refresh({
      sessionId,
      userId,
      items: baseItems,
      count: 1,
      scope: "media-list",
    })

    assert.deepEqual(result.recommendations[0]?.mediaRating, existingRating)
  })

  it("returns an empty recommendation list for a newly created session", async () => {
    const { service } = createHarness({
      repositoryOverrides: {
        getRecommendationsBySessionId: async () => [],
      },
    })

    const result = await service.getSessionRecommendations({ sessionId, userId })

    assert.deepEqual(result, {
      sessionId,
      recommendations: [],
    })
  })

  it("throws RecommendationSessionNotFoundError when reading a missing or foreign session", async () => {
    const { service } = createHarness({
      repositoryOverrides: {
        getSessionByIdAndUserId: async () => undefined,
      },
    })

    await assert.rejects(
      service.getSessionRecommendations({ sessionId, userId }),
      RecommendationSessionNotFoundError,
    )
  })

  it("generates initial recommendations when refreshing an empty session", async () => {
    const { service, repositoryCalls, quotaCalls, getLastGeneratorArgs } = createHarness({
      repositoryOverrides: {
        getRecommendationsBySessionId: async () => [],
      },
    })

    const result = await service.refresh({
      sessionId,
      userId,
      items: baseItems,
      count: 1,
      scope: "media-list",
    })

    assert.equal(result.sessionId, sessionId)
    assert.equal(result.recommendations.length, 1)
    assert.deepEqual(getLastGeneratorArgs()?.previousRecommendations, [])
    assert.equal(getLastGeneratorArgs()?.cacheKey, sessionId)
    assert.equal(repositoryCalls.addRecommendations, 1)
    assert.deepEqual(quotaCalls, [{ userId, scope: "media-list" }])
  })

  it("does not persist a token usage row when zero tokens were reported", async () => {
    const { service, savedTokenUsages } = createHarness({
      usageEvents: [{
        provider: AiProviderEnum.OPENCODE_GO,
        model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
        promptTokens: 0,
        cachedTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
      }],
    })

    await service.refresh({ sessionId, userId, items: baseItems, count: 1 })

    assert.deepEqual(savedTokenUsages, [])
  })

  it("records aggregated token usage on refresh for both successful and failed generations", async () => {
    const { service, savedTokenUsages } = createHarness({
      usageEvents: [
        {
          provider: AiProviderEnum.OPENCODE_GO,
          model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
          promptTokens: 500,
          cachedTokens: 200,
          completionTokens: 150,
          totalTokens: 650,
        },
        {
          provider: AiProviderEnum.OPENCODE_GO,
          model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
          promptTokens: 300,
          cachedTokens: 150,
          completionTokens: 100,
          totalTokens: 400,
        },
      ],
    })

    await service.refresh({ sessionId, userId, items: baseItems, count: 1 })

    assert.deepEqual(savedTokenUsages, [[{
      userId,
      sessionId,
      provider: AiProviderEnum.OPENCODE_GO,
      model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
      promptTokens: 800,
      cachedTokens: 350,
      completionTokens: 250,
      totalTokens: 1050,
    }]])

    const failingHarness = createHarness()
    failingHarness.generator.generate = async (args) => {
      args.onUsage?.({
        provider: AiProviderEnum.OPENCODE_GO,
        model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
        promptTokens: 250,
        cachedTokens: 50,
        completionTokens: 90,
        totalTokens: 340,
      })
      throw new Error("Refresh generation failed")
    }

    await assert.rejects(
      failingHarness.service.refresh({ sessionId, userId, items: baseItems, count: 1 }),
      /Refresh generation failed/,
    )

    assert.deepEqual(failingHarness.savedTokenUsages, [[{
      userId,
      sessionId,
      provider: AiProviderEnum.OPENCODE_GO,
      model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
      promptTokens: 250,
      cachedTokens: 50,
      completionTokens: 90,
      totalTokens: 340,
    }]])
  })

  it("does not fail recommendations or mask generation errors when saving token usage throws", async () => {
    const successHarness = createHarness({
      usageEvents: [{
        provider: AiProviderEnum.OPENCODE_GO,
        model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
        promptTokens: 100,
        cachedTokens: 0,
        completionTokens: 50,
        totalTokens: 150,
      }],
      tokenUsageRepositoryOverrides: {
        createMany: async () => {
          throw new Error("Token usage DB error")
        },
      },
    })

    const result = await successHarness.service.refresh({ sessionId, userId, items: baseItems, count: 1 })
    assert.equal(result.sessionId, sessionId)
    assert.equal(result.recommendations.length, 1)

    const failureHarness = createHarness({
      tokenUsageRepositoryOverrides: {
        createMany: async () => {
          throw new Error("Token usage DB error")
        },
      },
    })
    failureHarness.generator.generate = async (args) => {
      args.onUsage?.({
        provider: AiProviderEnum.OPENCODE_GO,
        model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
        promptTokens: 100,
        cachedTokens: 0,
        completionTokens: 50,
        totalTokens: 150,
      })
      throw new Error("Original generation error")
    }

    await assert.rejects(
      failureHarness.service.refresh({ sessionId, userId, items: baseItems, count: 1 }),
      /Original generation error/,
    )
  })
})
