import { Module } from "@nestjs/common"
import { DrizzleMediaRatingRepository } from "@/repositories/mediaRating/DrizzleMediaRatingRepository"
import { MediaRatingRepositorySymbol } from "@/repositories/mediaRating/MediaRatingRepositoryInterface"
import { DrizzleRecommendationRepository } from "@/repositories/recommendation/DrizzleRecommendationRepository"
import { RecommendationRepositorySymbol } from "@/repositories/recommendation/RecommendationRepositoryInterface"
import { DrizzleRecommendationTokenUsageRepository } from "@/repositories/recommendationTokenUsage/DrizzleRecommendationTokenUsageRepository"
import { RecommendationTokenUsageRepositorySymbol } from "@/repositories/recommendationTokenUsage/RecommendationTokenUsageRepositoryInterface"
import { MediaDetailsServiceModule } from "@/services/mediaDetails/mediaDetails.module"
import { RecommendationGeneratorModule } from "@/services/recommendationGenerator/recommendationGenerator.module"
import { RecommendationQuotaModule } from "@/services/recommendationQuota/recommendationQuota.module"
import { RecommendationsService } from "@/services/recommendations/recommendations.service"
import { TmdbResolverModule } from "@/services/tmdbResolver/tmdbResolver.module"

@Module({
  imports: [
    RecommendationGeneratorModule,
    RecommendationQuotaModule,
    MediaDetailsServiceModule,
    TmdbResolverModule,
  ],
  providers: [
    RecommendationsService,
    { provide: RecommendationRepositorySymbol, useClass: DrizzleRecommendationRepository },
    { provide: RecommendationTokenUsageRepositorySymbol, useClass: DrizzleRecommendationTokenUsageRepository },
    { provide: MediaRatingRepositorySymbol, useClass: DrizzleMediaRatingRepository },
  ],
  exports: [RecommendationsService],
})
export class RecommendationsServiceModule {}
