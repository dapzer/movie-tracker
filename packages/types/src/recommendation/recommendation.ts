import type { MediaDetailsType, MediaItemStatusNameEnum, MediaRatingType, MediaTypeEnum } from "../media"

export const RECOMMENDATION_COUNT_DEFAULT = 12
export const RECOMMENDATION_COUNT_MAX = 24
export const RECOMMENDATIONS_BATCH_SIZE = RECOMMENDATION_COUNT_DEFAULT

export interface RecommendationInputItemType {
  title: string
  originalTitle?: string
  releaseYear?: number
  mediaType: MediaTypeEnum
  rating?: number
  review?: string
  note?: string
}

export interface RecommendationItemType {
  title: string
  releaseYear: number
  mediaType: MediaTypeEnum
  reason: string
  mediaDetails?: MediaDetailsType
  mediaRating?: MediaRatingType
}

export interface RecommendationSessionType {
  id: string
  userId: string
  createdAt: Date
  updatedAt: Date
}

export interface StoredRecommendationType extends RecommendationItemType {
  id: string
  sessionId: string
  mediaId: number
  mediaDetailsId: string
  createdAt: Date
}

export interface MediaListRecommendationsSourceFiltersType {
  statuses?: MediaItemStatusNameEnum[]
  mediaTypes?: MediaTypeEnum[]
  genres?: number[]
}

export interface GenerateMediaListRecommendationsBodyType extends MediaListRecommendationsSourceFiltersType {
  count?: number
  sessionId: string
}

export interface RecommendationLimitType {
  limit: number
  remaining: number
  resetAt: string
}

export type MediaListRecommendationsLimitType = RecommendationLimitType

export interface CreateRecommendationSessionResponseType {
  sessionId: string
}

export interface RecommendationResponseType {
  sessionId: string
  recommendations: RecommendationItemType[]
}
