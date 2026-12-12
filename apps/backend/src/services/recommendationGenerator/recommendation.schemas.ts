import { MediaTypeEnum } from "@movie-tracker/types"
import { z } from "zod"

export const recommendationItemSchema = z.object({
  mediaType: z.enum([MediaTypeEnum.MOVIE, MediaTypeEnum.TV]),
  title: z.string().trim().min(1).max(300),
  releaseYear: z.number().int().min(1874).max(2200),
  reason: z.string().trim().min(1).max(1000),
})

export const recommendationTasteSummarySchema = z.object({
  summary: z.string().trim().min(1).max(4000),
})

export function createRecommendationBatchSchema(minimumCount = 1, maximumCount = minimumCount) {
  return z.object({
    recommendations: z.array(recommendationItemSchema).min(minimumCount).max(maximumCount),
  })
}
