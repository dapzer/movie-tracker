/* eslint-disable test/no-import-node-test -- Uses the existing Node/ts-node tooling without adding a test framework. */
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { MediaDetailsType, MediaTypeEnum, RecommendationItemType } from "@movie-tracker/types"
import { LockAcquisitionError } from "redlock-universal"
import { RecommendationRepositoryInterface } from "@/repositories/recommendation/RecommendationRepositoryInterface"
import { GenerateRecommendationsArgsDto } from "@/services/recommendationGenerator/dto/generateRecommendations.dto"
import { RecommendationGeneratorService } from "@/services/recommendationGenerator/recommendationGenerator.service"
import {
  RECOMMENDATIONS_RATE_LIMIT,
  RECOMMENDATIONS_RATE_LIMIT_TTL,
} from "@/services/recommendations/recommendations.constants"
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

interface RedisQuotaEntry {
  hits: number
  ttl: number
}

function createHarness(options: {
  repositoryOverrides?: Partial<RecommendationRepositoryInterface>
  candidates?: RecommendationItemType[]
  resolveFn?: (args: { title: string, year?: number, type: "movie" | "tv" }) => Promise<{ id: number, type: "movie" | "tv", releaseDate?: string }>
  detailsFn?: (args: { mediaId: number, mediaType: MediaTypeEnum }) => Promise<MediaDetailsType | null>
  redlockFn?: (key: string, fn: () => Promise<unknown>, opts?: unknown) => Promise<unknown>
  redisKeyPrefix?: string
  initialQuota?: Record<string, RedisQuotaEntry>
} = {}) {
  const repositoryCalls = {
    createSession: 0,
    addRecommendations: 0,
  }
  const repository: RecommendationRepositoryInterface = {
    createSession: async () => {
      repositoryCalls.createSession++
      return { id: sessionId, userId, createdAt: new Date(), updatedAt: new Date() }
    },
    getSessionByIdAndUserId: async () => ({ id: sessionId, userId, createdAt: new Date(), updatedAt: new Date() }),
    getRecommendationsBySessionId: async () => [],
    addRecommendations: async (args) => {
      repositoryCalls.addRecommendations++
      return args.recommendations.map(item => ({
        ...item,
        id: "00320f1a-24b6-4e66-98c1-2d590dce9b32",
        sessionId: args.sessionId,
        mediaId: item.mediaDetails.mediaId,
        mediaDetailsId: item.mediaDetails.id,
        createdAt: new Date(),
      }))
    },
    ...options.repositoryOverrides,
  }

  const defaultCandidates = options.candidates ?? [makeRecommendation()]
  let lastGeneratorArgs: GenerateRecommendationsArgsDto<unknown> | undefined
  const generator = {
    generate: async <T>(args: GenerateRecommendationsArgsDto<T>) => {
      lastGeneratorArgs = args as GenerateRecommendationsArgsDto<unknown>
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

  const drizzle = { runInTransaction: async (fn: () => Promise<unknown>) => fn() }
  const redlock = {
    using: options.redlockFn ?? (async (_key: string, fn: () => Promise<unknown>) => fn()),
  }

  const redisStore = new Map<string, RedisQuotaEntry>(Object.entries(options.initialQuota ?? {}))
  const redisCalls: Array<{ command: string, args: string[] }> = []
  const throttlerStorage = {
    redis: {
      options: { keyPrefix: options.redisKeyPrefix ?? "" },
      call: async (command: string, ...args: string[]) => {
        redisCalls.push({ command, args })

        if (command === "GET") {
          const entry = redisStore.get(args[0])
          return entry ? String(entry.hits) : null
        }

        if (command === "PTTL") {
          const entry = redisStore.get(args[0])
          return entry ? entry.ttl : -2
        }

        if (command === "EVAL") {
          const [script, _numKeys, key, limitArg, ttlArg] = args
          const current = redisStore.get(key)

          if (script.includes("INCR")) {
            const limit = Number(limitArg)
            const ttl = Number(ttlArg)
            const currentHits = current?.hits ?? 0
            if (currentHits >= limit) {
              return [0, currentHits, current?.ttl ?? -2]
            }
            const nextHits = currentHits + 1
            const nextTtl = current && current.ttl > 0 ? current.ttl : ttl
            redisStore.set(key, { hits: nextHits, ttl: nextTtl })
            return [1, nextHits, nextTtl]
          }

          if (script.includes("DECR")) {
            if (!current || current.hits <= 1) {
              redisStore.delete(key)
              return 0
            }
            const nextHits = current.hits - 1
            redisStore.set(key, { hits: nextHits, ttl: current.ttl })
            return nextHits
          }
        }

        throw new Error(`Unexpected Redis command: ${command}`)
      },
    },
  }

  const service = new RecommendationsService(
    repository,
    generator as unknown as RecommendationGeneratorService,
    tmdbResolver as never,
    mediaDetailsService as never,
    drizzle as never,
    redlock as never,
    throttlerStorage as never,
  )

  return {
    service,
    repositoryCalls,
    generator,
    defaultDetails,
    resolutionCalls,
    detailsCalls,
    redisCalls,
    redisStore,
    getLastGeneratorArgs: () => lastGeneratorArgs,
  }
}

describe("RecommendationsService", () => {
  it("creates a session, enriches recommendations, consumes 1 quota slot, and saves the first batch", async () => {
    const { service, repositoryCalls, defaultDetails, resolutionCalls, detailsCalls } = createHarness()

    const result = await service.create({ userId, items: baseItems, count: 1, scope: "media-list" })
    const limit = await service.getLimit({ userId, scope: "media-list" })

    assert.equal(result.sessionId, sessionId)
    assert.deepEqual(result.recommendations, [{ ...makeRecommendation(), mediaDetails: defaultDetails }])
    assert.deepEqual(resolutionCalls, [{ title: "Dark", year: 2017, type: MediaTypeEnum.TV }])
    assert.deepEqual(detailsCalls, [{
      mediaId: 123,
      mediaType: MediaTypeEnum.TV,
      currentDetails: null,
      skipError: true,
    }])
    assert.equal(repositoryCalls.createSession, 1)
    assert.equal(repositoryCalls.addRecommendations, 1)
    assert.equal(limit.remaining, RECOMMENDATIONS_RATE_LIMIT - 1)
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

    const result = await service.create({ userId, items: baseItems, count: 1 })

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

    const result = await service.create({ userId, items: baseItems, count: 1 })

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

    const result = await service.create({ userId, items: baseItems, count: 1 })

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

    const result = await service.create({
      userId,
      items: baseItems,
      count: 2,
      excludeMediaKeys: ["movie:550"],
    })

    assert.deepEqual(result.recommendations.map(item => item.mediaDetails?.mediaId), [10, 20])
    assert.deepEqual(detailsCalls.map(call => call.mediaId), [10, 20])
  })

  it("passes stored history to generation, excludes previous mediaIds, and appends a refreshed batch", async () => {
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

  it("does not generate recommendations or consume quota for a missing session", async () => {
    let generated = false
    const { service, generator } = createHarness({
      repositoryOverrides: {
        getSessionByIdAndUserId: async () => undefined,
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
    const limit = await service.getLimit({ userId, scope: "media-list" })
    assert.equal(generated, false)
    assert.equal(limit.remaining, RECOMMENDATIONS_RATE_LIMIT)
  })

  it("refunds reserved quota and does not create a session when generation fails", async () => {
    const { service, repositoryCalls, generator } = createHarness({
      initialQuota: {
        [`recommendations:limit:media-list:${userId}`]: { hits: 2, ttl: 300_000 },
      },
    })
    generator.generate = async () => {
      throw new Error("Provider failed")
    }

    await assert.rejects(
      service.create({ userId, items: baseItems, count: 1, scope: "media-list" }),
      /Provider failed/,
    )
    const limit = await service.getLimit({ userId, scope: "media-list" })
    assert.equal(repositoryCalls.createSession, 0)
    assert.equal(repositoryCalls.addRecommendations, 0)
    assert.equal(limit.remaining, RECOMMENDATIONS_RATE_LIMIT - 2)
  })

  it("rejects with RecommendationRateLimitExceededError when user quota is exhausted without calling AI", async () => {
    let generated = false
    const { service, generator } = createHarness({
      initialQuota: {
        [`recommendations:limit:media-list:${userId}`]: { hits: RECOMMENDATIONS_RATE_LIMIT, ttl: 120_000 },
      },
    })
    generator.generate = async () => {
      generated = true
      return []
    }

    await assert.rejects(
      service.create({ userId, items: baseItems, count: 1, scope: "media-list" }),
      (error: unknown) => {
        assert.ok(error instanceof RecommendationRateLimitExceededError)
        assert.equal(error.userId, userId)
        assert.equal(error.scope, "media-list")
        assert.equal(error.limit, RECOMMENDATIONS_RATE_LIMIT)
        assert.ok(!Number.isNaN(Date.parse(error.resetAt)))
        return true
      },
    )
    assert.equal(generated, false)
  })

  it("reads quota hits and TTL for userId + scope without consuming quota", async () => {
    const { service, redisCalls } = createHarness({
      redisKeyPrefix: "test:",
      initialQuota: {
        [`test:recommendations:limit:media-list:${userId}`]: { hits: 3, ttl: 300_000 },
      },
    })
    const earliestReset = Date.now() + 300_000

    const result = await service.getLimit({ userId, scope: "media-list" })

    assert.equal(result.limit, RECOMMENDATIONS_RATE_LIMIT)
    assert.equal(result.remaining, 2)
    assert.ok(Date.parse(result.resetAt) >= earliestReset)
    assert.ok(Date.parse(result.resetAt) <= Date.now() + 300_000)
    assert.deepEqual(redisCalls.map(call => call.command), ["GET", "PTTL"])
    assert.equal(redisCalls[0]?.args[0], `test:recommendations:limit:media-list:${userId}`)
  })

  it("isolates quotas across different scopes", async () => {
    const { service } = createHarness({
      initialQuota: {
        [`recommendations:limit:media-list:${userId}`]: { hits: 5, ttl: 120_000 },
      },
    })

    const mediaListLimit = await service.getLimit({ userId, scope: "media-list" })
    const defaultLimit = await service.getLimit({ userId, scope: "default" })

    assert.equal(mediaListLimit.remaining, 0)
    assert.equal(defaultLimit.remaining, RECOMMENDATIONS_RATE_LIMIT)
  })

  it("returns a full limit and the next window expiry when no request has been made", async () => {
    const { service } = createHarness()
    const earliestReset = Date.now() + RECOMMENDATIONS_RATE_LIMIT_TTL

    const result = await service.getLimit({ userId, scope: "media-list" })

    assert.equal(result.remaining, RECOMMENDATIONS_RATE_LIMIT)
    assert.ok(Date.parse(result.resetAt) >= earliestReset)
    assert.ok(Date.parse(result.resetAt) <= Date.now() + RECOMMENDATIONS_RATE_LIMIT_TTL)
    assert.ok(!Number.isNaN(Date.parse(result.resetAt)))
  })
})
