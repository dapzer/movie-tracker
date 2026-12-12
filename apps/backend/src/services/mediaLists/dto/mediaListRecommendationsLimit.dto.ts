import { createZodDto } from "nestjs-zod"
import { z } from "zod"

const mediaListRecommendationsLimitSchema = z.object({
  limit: z.number().int().nonnegative().meta({ example: 5 }),
  remaining: z.number().int().nonnegative().meta({ example: 4 }),
  resetAt: z.iso.datetime().meta({ example: "2026-11-22T15:00:00.000Z" }),
})

export class MediaListRecommendationsLimitDto extends createZodDto(mediaListRecommendationsLimitSchema) {}
