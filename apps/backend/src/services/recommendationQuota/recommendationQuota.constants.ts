import { getMillisecondsFromMins } from "@movie-tracker/utils"

export const RECOMMENDATION_QUOTA_LIMIT = 5
export const RECOMMENDATION_QUOTA_TTL = getMillisecondsFromMins(30)

export const RECOMMENDATION_QUOTA_SCOPES = {
  "default": {
    limit: RECOMMENDATION_QUOTA_LIMIT,
    ttl: RECOMMENDATION_QUOTA_TTL,
  },
  "media-list": {
    limit: RECOMMENDATION_QUOTA_LIMIT,
    ttl: RECOMMENDATION_QUOTA_TTL,
  },
} as const

export type RecommendationQuotaScope = keyof typeof RECOMMENDATION_QUOTA_SCOPES
