import {
  MediaDetailsType,
  RecommendationItemType,
  RecommendationSessionType,
  StoredRecommendationType,
} from "@movie-tracker/types"

export const RecommendationRepositorySymbol = Symbol("RecommendationRepository")

export type RecommendationToStoreType = RecommendationItemType & {
  mediaDetails: MediaDetailsType
}

export interface RecommendationRepositoryInterface {
  createSession: (args: { userId: string }) => Promise<RecommendationSessionType>

  getSessionByIdAndUserId: (args: {
    sessionId: string
    userId: string
  }) => Promise<RecommendationSessionType | undefined>

  getRecommendationsBySessionId: (
    sessionId: string,
    userId?: string,
  ) => Promise<StoredRecommendationType[]>

  addRecommendations: (args: {
    sessionId: string
    recommendations: RecommendationToStoreType[]
  }) => Promise<void>
}
