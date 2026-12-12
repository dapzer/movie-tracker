import {
  MEDIA_ITEM_TRACKING_NOTE_MAX_LENGTH,
  MEDIA_REVIEW_CONTENT_MAX_LENGTH,
  MediaTypeEnum,
} from "@movie-tracker/types"
import { createZodDto } from "nestjs-zod"
import { z } from "zod"
import { recommendationItemSchema } from "@/services/recommendationGenerator/recommendation.schemas"

export const recommendationGeneratorInputItemSchema = z.object({
  title: z.string().trim().min(1).max(300),
  originalTitle: z.string().trim().min(1).max(300).optional(),
  releaseYear: z.number().int().min(1874).max(2200).optional(),
  mediaType: z.enum(MediaTypeEnum),
  rating: z.number().min(0).max(10).optional(),
  review: z.string().max(MEDIA_REVIEW_CONTENT_MAX_LENGTH).optional(),
  note: z.string().max(MEDIA_ITEM_TRACKING_NOTE_MAX_LENGTH).optional(),
})

export const acceptRecommendationCandidatesSchema = z.object({
  candidates: z.array(recommendationItemSchema),
  neededCount: z.number().int().min(1),
})

export function createCandidateAcceptanceResultSchema<T extends z.ZodType>(acceptedItemSchema: T) {
  return z.object({
    accepted: z.array(acceptedItemSchema),
    rejected: z.array(recommendationItemSchema),
  })
}

export const candidateAcceptanceResultSchema = createCandidateAcceptanceResultSchema(recommendationItemSchema)

export const generateRecommendationsArgsSchema = z.object({
  items: z.array(recommendationGeneratorInputItemSchema).min(1),
  count: z.number().int().min(1),
  previousRecommendations: z.array(recommendationItemSchema).optional(),
  cacheKey: z.string().min(1).optional(),
})

export class RecommendationGeneratorInputItemDto extends createZodDto(recommendationGeneratorInputItemSchema) {}

export class AcceptRecommendationCandidatesDto extends createZodDto(acceptRecommendationCandidatesSchema) {}

export class CandidateAcceptanceResultDto extends createZodDto(candidateAcceptanceResultSchema) {}

export class GenerateRecommendationsInputDto extends createZodDto(generateRecommendationsArgsSchema) {}

export type GeneratedRecommendationItem = z.infer<typeof recommendationItemSchema>

export type CandidateAcceptanceResult<T = GeneratedRecommendationItem>
  = Omit<z.infer<typeof candidateAcceptanceResultSchema>, "accepted"> & {
    accepted: T[]
  }

export type AcceptRecommendationCandidatesFn<T = GeneratedRecommendationItem> = (
  args: z.infer<typeof acceptRecommendationCandidatesSchema>,
) => Promise<CandidateAcceptanceResult<T>>

export type GenerateRecommendationsArgsDto<T = GeneratedRecommendationItem>
  = z.infer<typeof generateRecommendationsArgsSchema> & {
    acceptCandidates?: AcceptRecommendationCandidatesFn<T>
  }
