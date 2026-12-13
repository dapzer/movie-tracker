import { Module } from "@nestjs/common"
import { RecommendationQuotaService } from "@/services/recommendationQuota/recommendationQuota.service"

@Module({
  providers: [RecommendationQuotaService],
  exports: [RecommendationQuotaService],
})
export class RecommendationQuotaModule {}
