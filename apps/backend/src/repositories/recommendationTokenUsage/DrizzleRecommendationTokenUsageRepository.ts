import { recommendationTokenUsages } from "@movie-tracker/database"
import { Injectable } from "@nestjs/common"
import {
  CreateRecommendationTokenUsageArgs,
  RecommendationTokenUsageRepositoryInterface,
} from "@/repositories/recommendationTokenUsage/RecommendationTokenUsageRepositoryInterface"
import { DrizzleService } from "@/services/drizzle/drizzle.service"

@Injectable()
export class DrizzleRecommendationTokenUsageRepository implements RecommendationTokenUsageRepositoryInterface {
  constructor(private readonly drizzle: DrizzleService) {}

  async createMany(records: CreateRecommendationTokenUsageArgs[]): Promise<void> {
    if (!records.length) {
      return
    }

    await this.drizzle.client
      .insert(recommendationTokenUsages)
      .values(records.map(record => ({
        userId: record.userId,
        sessionId: record.sessionId,
        provider: record.provider,
        model: record.model,
        promptTokens: record.promptTokens,
        cachedTokens: record.cachedTokens,
        completionTokens: record.completionTokens,
        totalTokens: record.totalTokens,
      })))
  }
}
