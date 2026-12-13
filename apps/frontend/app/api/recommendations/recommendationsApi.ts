import type { CreateRecommendationSessionResponseType, RecommendationResponseType } from "@movie-tracker/types"
import type { RequestOptions } from "@movie-tracker/utils"
import { api } from "~/api/instance"

export async function createRecommendationSessionApi(options?: RequestOptions) {
  return api.post<CreateRecommendationSessionResponseType>("recommendations/sessions", undefined, options)
}

export async function getRecommendationSessionApi(sessionId: string, options?: RequestOptions) {
  return api.get<RecommendationResponseType>(`recommendations/sessions/${sessionId}`, options)
}
