import { MediaTypeEnum } from "@movie-tracker/types"
import { createZodDto } from "nestjs-zod"
import { z } from "zod"
import { MediaDetailsDto } from "@/services/mediaDetails/dto/mediaDetails.dto"
import { MediaRatingDto } from "@/services/mediaRatings/dto/mediaRating.dto"
import { recommendationItemSchema } from "@/services/recommendationGenerator/recommendation.schemas"

const recommendationItemDtoSchema = recommendationItemSchema.extend({
  mediaType: recommendationItemSchema.shape.mediaType.meta({ example: MediaTypeEnum.MOVIE }),
  title: recommendationItemSchema.shape.title.meta({ example: "Oldboy" }),
  releaseYear: recommendationItemSchema.shape.releaseYear.meta({ example: 2003 }),
  reason: recommendationItemSchema.shape.reason.meta({
    example: "Recommended for its intense atmosphere and unconventional revenge story.",
  }),
  mediaDetails: MediaDetailsDto.schema,
  mediaRating: MediaRatingDto.schema.optional(),
})

const createRecommendationSessionResponseDtoSchema = z.object({
  sessionId: z.uuid().meta({ format: "uuid" }),
})

const recommendationResponseDtoSchema = z.object({
  sessionId: z.uuid().meta({ format: "uuid" }),
  recommendations: z.array(recommendationItemDtoSchema),
})

export class RecommendationItemDto extends createZodDto(recommendationItemDtoSchema) {}

export class CreateRecommendationSessionResponseDto extends createZodDto(createRecommendationSessionResponseDtoSchema) {}

export class RecommendationResponseDto extends createZodDto(recommendationResponseDtoSchema) {}

export class RecommendationSessionParamsDto extends createZodDto(z.object({
  sessionId: z.uuid().meta({ format: "uuid" }),
})) {}
