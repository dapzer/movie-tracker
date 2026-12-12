import { MediaTypeEnum } from "@movie-tracker/types"
import { z } from "zod"
import { recommendationGeneratorInputItemSchema } from "@/services/recommendationGenerator/dto/generateRecommendations.dto"
import { RECOMMENDATION_QUOTA_SCOPES, RecommendationQuotaScope } from "@/services/recommendationQuota/recommendationQuota.constants"

export const RECOMMENDATION_COUNT_DEFAULT = 10
export const RECOMMENDATION_COUNT_MAX = 24

const recommendationQuotaScopeValues = Object.keys(RECOMMENDATION_QUOTA_SCOPES) as [
  RecommendationQuotaScope,
  ...RecommendationQuotaScope[],
]

const mediaIdentitySchema = z.object({
  mediaId: z.number().int(),
  mediaType: z.enum(MediaTypeEnum),
})

export const refreshRecommendationsArgsSchema = z.object({
  sessionId: z.string().min(1),
  userId: z.string().min(1),
  items: z.array(recommendationGeneratorInputItemSchema).min(1),
  count: z.number().int().min(1),
  scope: z.enum(recommendationQuotaScopeValues).optional(),
  excludeMediaItems: z.array(mediaIdentitySchema).optional(),
})

export type RefreshRecommendationsArgsDto = z.infer<typeof refreshRecommendationsArgsSchema> & {
  signal?: AbortSignal
}
