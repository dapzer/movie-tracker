import { getMillisecondsFromMins } from "@movie-tracker/utils"

export const RECOMMENDATIONS_RATE_LIMIT = 5
export const RECOMMENDATIONS_RATE_LIMIT_TTL = getMillisecondsFromMins(15)

export const RECOMMENDATION_LIMIT_SCOPES = {
  "default": {
    limit: RECOMMENDATIONS_RATE_LIMIT,
    ttl: RECOMMENDATIONS_RATE_LIMIT_TTL,
  },
  "media-list": {
    limit: RECOMMENDATIONS_RATE_LIMIT,
    ttl: RECOMMENDATIONS_RATE_LIMIT_TTL,
  },
} as const

export type RecommendationLimitScope = keyof typeof RECOMMENDATION_LIMIT_SCOPES
