/* eslint-disable test/no-import-node-test -- Uses the existing Node/ts-node tooling without adding a test framework. */
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  RECOMMENDATION_QUOTA_LIMIT,
  RECOMMENDATION_QUOTA_TTL,
} from "@/services/recommendationQuota/recommendationQuota.constants"
import { RecommendationQuotaService } from "@/services/recommendationQuota/recommendationQuota.service"
import { RecommendationRateLimitExceededError } from "@/shared/errors/recommendation"

const userId = "7e390f1e-b40d-4d0c-938f-cde5137ea995"

interface RedisQuotaEntry {
  hits: number
  ttl: number
}

function createHarness(options: {
  redisKeyPrefix?: string
  initialQuota?: Record<string, RedisQuotaEntry>
} = {}) {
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

  return {
    service: new RecommendationQuotaService(throttlerStorage as never),
    redisCalls,
    redisStore,
  }
}

describe("RecommendationQuotaService", () => {
  it("consumes 1 quota slot when withQuota succeeds", async () => {
    const { service } = createHarness()

    const value = await service.withQuota({ userId, scope: "media-list" }, async () => "ok")
    const limit = await service.getLimit({ userId, scope: "media-list" })

    assert.equal(value, "ok")
    assert.equal(limit.limit, RECOMMENDATION_QUOTA_LIMIT)
    assert.equal(limit.remaining, RECOMMENDATION_QUOTA_LIMIT - 1)
  })

  it("refunds reserved quota when the wrapped action fails", async () => {
    const { service } = createHarness({
      initialQuota: {
        [`recommendations:limit:media-list:${userId}`]: { hits: 2, ttl: 300_000 },
      },
    })

    await assert.rejects(
      service.withQuota({ userId, scope: "media-list" }, async () => {
        throw new Error("Upstream failed")
      }),
      /Upstream failed/,
    )

    const limit = await service.getLimit({ userId, scope: "media-list" })
    assert.equal(limit.remaining, RECOMMENDATION_QUOTA_LIMIT - 2)
  })

  it("rejects with RecommendationRateLimitExceededError when quota is exhausted without executing action", async () => {
    let executed = false
    const { service } = createHarness({
      initialQuota: {
        [`recommendations:limit:media-list:${userId}`]: { hits: RECOMMENDATION_QUOTA_LIMIT, ttl: 120_000 },
      },
    })

    await assert.rejects(
      service.withQuota({ userId, scope: "media-list" }, async () => {
        executed = true
        return "unreachable"
      }),
      (error: unknown) => {
        assert.ok(error instanceof RecommendationRateLimitExceededError)
        assert.equal(error.userId, userId)
        assert.equal(error.scope, "media-list")
        assert.equal(error.limit, RECOMMENDATION_QUOTA_LIMIT)
        assert.ok(!Number.isNaN(Date.parse(error.resetAt)))
        return true
      },
    )
    assert.equal(executed, false)
  })

  it("reads quota hits and TTL for userId + scope without consuming quota or duplicating Redis keyPrefix", async () => {
    const { service, redisCalls } = createHarness({
      redisKeyPrefix: "test:",
      initialQuota: {
        [`recommendations:limit:media-list:${userId}`]: { hits: 3, ttl: 300_000 },
      },
    })
    const earliestReset = Date.now() + 300_000

    const result = await service.getLimit({ userId, scope: "media-list" })

    assert.equal(result.limit, RECOMMENDATION_QUOTA_LIMIT)
    assert.equal(result.remaining, 2)
    assert.ok(Date.parse(result.resetAt) >= earliestReset)
    assert.ok(Date.parse(result.resetAt) <= Date.now() + 300_000)
    assert.deepEqual(redisCalls.map(call => call.command), ["GET", "PTTL"])
    assert.equal(redisCalls[0]?.args[0], `recommendations:limit:media-list:${userId}`)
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
    assert.equal(defaultLimit.remaining, RECOMMENDATION_QUOTA_LIMIT)
  })

  it("returns a full limit and the next window expiry when no request has been made", async () => {
    const { service } = createHarness()
    const earliestReset = Date.now() + RECOMMENDATION_QUOTA_TTL

    const result = await service.getLimit({ userId, scope: "media-list" })

    assert.equal(result.remaining, RECOMMENDATION_QUOTA_LIMIT)
    assert.ok(Date.parse(result.resetAt) >= earliestReset)
    assert.ok(Date.parse(result.resetAt) <= Date.now() + RECOMMENDATION_QUOTA_TTL)
    assert.ok(!Number.isNaN(Date.parse(result.resetAt)))
  })
})
