import { MediaTypeEnum } from "@movie-tracker/types"
import { createZodDto } from "nestjs-zod"
import { z } from "zod"
import { MediaDetailsDto } from "@/services/mediaDetails/dto/mediaDetails.dto"

const recommendationItemDtoSchema = z.object({
  mediaType: z.enum([MediaTypeEnum.MOVIE, MediaTypeEnum.TV]).meta({ example: MediaTypeEnum.MOVIE }),
  title: z.string().trim().min(1).max(300).meta({ example: "Oldboy" }),
  releaseYear: z.number().int().min(1874).max(2200).meta({ example: 2003 }),
  reason: z.string().trim().min(1).max(1000).meta({
    example: "Recommended for its intense atmosphere and unconventional revenge story.",
  }),
  mediaDetails: MediaDetailsDto.schema,
})

const recommendationResponseDtoSchema = z.object({
  sessionId: z.uuid().meta({ format: "uuid" }),
  recommendations: z.array(recommendationItemDtoSchema),
})

export class RecommendationItemDto extends createZodDto(recommendationItemDtoSchema) {}

export class RecommendationResponseDto extends createZodDto(recommendationResponseDtoSchema) {}

export class RecommendationSessionParamsDto extends createZodDto(z.object({
  sessionId: z.uuid().meta({ format: "uuid" }),
})) {}
