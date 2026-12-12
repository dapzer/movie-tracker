import { MediaTypeEnum } from "@movie-tracker/types"
import { createZodDto } from "nestjs-zod"
import { z } from "zod"
import { recommendationGeneratorInputItemSchema } from "@/services/recommendationGenerator/dto/generateRecommendations.dto"
import { RECOMMENDATION_QUOTA_SCOPES, RecommendationQuotaScope } from "@/services/recommendationQuota/recommendationQuota.constants"

export const RECOMMENDATION_COUNT_DEFAULT = 10
export const RECOMMENDATION_COUNT_MAX = 24
export const RECOMMENDATION_INPUT_ITEMS_MAX = 100

const recommendationQuotaScopeValues = Object.keys(RECOMMENDATION_QUOTA_SCOPES) as [
  RecommendationQuotaScope,
  ...RecommendationQuotaScope[],
]

const recommendationInputItemSchema = recommendationGeneratorInputItemSchema.extend({
  title: recommendationGeneratorInputItemSchema.shape.title.meta({ example: "Fight Club" }),
  originalTitle: recommendationGeneratorInputItemSchema.shape.originalTitle.meta({ example: "Fight Club" }),
  releaseYear: recommendationGeneratorInputItemSchema.shape.releaseYear.meta({ example: 1999 }),
  mediaType: recommendationGeneratorInputItemSchema.shape.mediaType.meta({
    enum: MediaTypeEnum,
    example: MediaTypeEnum.MOVIE,
  }),
  rating: recommendationGeneratorInputItemSchema.shape.rating.meta({ minimum: 0, maximum: 10, example: 9 }),
  review: recommendationGeneratorInputItemSchema.shape.review.meta({
    example: "Great atmosphere and memorable ending.",
  }),
  note: recommendationGeneratorInputItemSchema.shape.note.meta({
    example: "Would like something similarly unconventional.",
  }),
})

const generateRecommendationsSchema = z.object({
  items: z.array(recommendationInputItemSchema).min(1).max(RECOMMENDATION_INPUT_ITEMS_MAX),
  count: z.number().int().min(1).max(RECOMMENDATION_COUNT_MAX).optional().default(RECOMMENDATION_COUNT_DEFAULT).meta({
    minimum: 1,
    maximum: RECOMMENDATION_COUNT_MAX,
    example: RECOMMENDATION_COUNT_DEFAULT,
  }),
})

const mediaIdentitySchema = z.object({
  mediaId: z.number().int(),
  mediaType: z.enum(MediaTypeEnum),
})

export const createRecommendationsArgsSchema = z.object({
  userId: z.string().min(1),
  items: z.array(recommendationGeneratorInputItemSchema).min(1),
  count: z.number().int().min(1),
  scope: z.enum(recommendationQuotaScopeValues).optional(),
  excludeMediaItems: z.array(mediaIdentitySchema).optional(),
})

export const refreshRecommendationsArgsSchema = createRecommendationsArgsSchema.extend({
  sessionId: z.string().min(1),
})

export class GenerateRecommendationsDto extends createZodDto(generateRecommendationsSchema) {}

export type CreateRecommendationsArgsDto = z.infer<typeof createRecommendationsArgsSchema>

export type RefreshRecommendationsArgsDto = z.infer<typeof refreshRecommendationsArgsSchema>
