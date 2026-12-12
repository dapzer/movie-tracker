export const RecommendationTokenUsageRepositorySymbol = Symbol("RecommendationTokenUsageRepository")

export interface CreateRecommendationTokenUsageArgs {
  userId: string
  sessionId: string
  provider: string
  model: string
  promptTokens: number
  cachedTokens: number
  completionTokens: number
  totalTokens: number
}

export interface RecommendationTokenUsageRepositoryInterface {
  createMany: (records: CreateRecommendationTokenUsageArgs[]) => Promise<void>
}
