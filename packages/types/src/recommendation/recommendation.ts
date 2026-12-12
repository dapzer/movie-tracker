import type { AiTokenUsageType } from "../ai"
import type { MediaDetailsType, MediaItemStatusNameEnum, MediaRatingType, MediaTypeEnum } from "../media"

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

export interface GenerateRecommendationsBodyType {
  items: RecommendationInputItemType[]
  count?: number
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

export interface RecommendationTokenUsageType extends AiTokenUsageType {
  id: string
  userId: string
  sessionId: string
  provider: string
  model: string
  createdAt: Date
}
