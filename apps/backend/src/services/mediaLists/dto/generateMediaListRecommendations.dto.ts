import { MediaItemStatusNameEnum, MediaTypeEnum } from "@movie-tracker/types"
import { createZodDto } from "nestjs-zod"
import { z } from "zod"
import {
  RECOMMENDATION_COUNT_DEFAULT,
  RECOMMENDATION_COUNT_MAX,
} from "@/services/recommendations/dto/generateRecommendations.dto"

const generateMediaListRecommendationsSchema = z.object({
  count: z.number().int().min(1).max(RECOMMENDATION_COUNT_MAX).optional().default(RECOMMENDATION_COUNT_DEFAULT).meta({
    minimum: 1,
    maximum: RECOMMENDATION_COUNT_MAX,
    example: RECOMMENDATION_COUNT_DEFAULT,
  }),
  sessionId: z.uuid().meta({ format: "uuid" }),
  statuses: z.array(z.enum(MediaItemStatusNameEnum)).max(Object.values(MediaItemStatusNameEnum).length).optional().meta({
    enum: MediaItemStatusNameEnum,
    isArray: true,
    example: [MediaItemStatusNameEnum.VIEWED],
  }),
  mediaTypes: z.array(z.enum(MediaTypeEnum)).max(Object.values(MediaTypeEnum).length).optional().meta({
    enum: MediaTypeEnum,
    isArray: true,
    example: [MediaTypeEnum.MOVIE],
  }),
  genres: z.array(z.number().int().positive()).max(50).optional().meta({
    isArray: true,
    example: [18, 28],
  }),
})

export class GenerateMediaListRecommendationsDto extends createZodDto(generateMediaListRecommendationsSchema) {}
