import { Module } from "@nestjs/common"
import { RecommendationsController } from "@/delivery/http/recommendations/recommendations.controller"
import { RecommendationsServiceModule } from "@/services/recommendations/recommendations.module"

@Module({
  imports: [RecommendationsServiceModule],
  controllers: [RecommendationsController],
})
export class RecommendationsModule {}
