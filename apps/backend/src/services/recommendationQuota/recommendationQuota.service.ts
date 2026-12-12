import { MediaListRecommendationsLimitType } from "@movie-tracker/types"
import { ThrottlerStorageRedisService } from "@nest-lab/throttler-storage-redis"
import { Injectable, Logger } from "@nestjs/common"
import { InjectThrottlerStorage } from "@nestjs/throttler"
import {
  RECOMMENDATION_QUOTA_SCOPES,
  RecommendationQuotaScope,
} from "@/services/recommendationQuota/recommendationQuota.constants"
import { RecommendationRateLimitExceededError } from "@/shared/errors/recommendation"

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

export interface RecommendationQuotaPolicy {
  limit: number
  ttl: number
}

export interface RecommendationQuotaKeyArgs {
  userId: string
  scope: RecommendationQuotaScope
}

@Injectable()
export class RecommendationQuotaService {
  private readonly logger = new Logger(RecommendationQuotaService.name)

  constructor(
    @InjectThrottlerStorage()
    private readonly throttlerStorage: ThrottlerStorageRedisService,
  ) {}

  private buildQuotaKey(args: RecommendationQuotaKeyArgs): string {
    const keyPrefix = this.throttlerStorage.redis.options.keyPrefix ?? ""
    return `${keyPrefix}recommendations:limit:${args.scope}:${args.userId}`
  }

  private async resolvePolicy(args: RecommendationQuotaKeyArgs): Promise<RecommendationQuotaPolicy> {
    const scopeConfig = RECOMMENDATION_QUOTA_SCOPES[args.scope]
    return {
      limit: scopeConfig.limit,
      ttl: scopeConfig.ttl,
    }
  }

  private async reserve(args: RecommendationQuotaKeyArgs): Promise<void> {
    const policy = await this.resolvePolicy(args)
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

  private async refund(args: RecommendationQuotaKeyArgs): Promise<void> {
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

  async withQuota<T>(args: RecommendationQuotaKeyArgs, fn: () => Promise<T>): Promise<T> {
    await this.reserve(args)

    try {
      return await fn()
    }
    catch (error) {
      await this.refund(args)
      throw error
    }
  }

  async getLimit(args: RecommendationQuotaKeyArgs): Promise<MediaListRecommendationsLimitType> {
    const policy = await this.resolvePolicy(args)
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
}
