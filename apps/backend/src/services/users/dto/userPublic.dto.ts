import { createZodDto } from "nestjs-zod"
import { z } from "zod"
import { zDateTimeString } from "@/shared/dto/zod.utils"
import { UserDto } from "./user.dto"

const userPublicSchema = z.object({
  id: z.uuid().meta({ format: "uuid", example: "a23d2b67-8a7e-4f70-9c8b-0a8f7a53c021" }),
  name: z.string().meta({ example: "Raphaël Ambrosius Costeau" }),
  image: z.string().optional().meta({ example: "https://avatars.githubusercontent.com/u/00000?v=4" }),
  createdAt: zDateTimeString.meta({ format: "date-time", example: "2026-04-28T12:34:56.000Z" }),
})

const managedUserEntitiesStatsSchema = z.object({
  mediaListCount: z.number().meta({ example: 3 }),
  publicMediaListCount: z.number().meta({ example: 1 }),
  mediaItemsCount: z.number().meta({ example: 42 }),
  mediaRatingsCount: z.number().meta({ example: 18 }),
  releaseSubscriptionsCount: z.number().meta({ example: 5 }),
  followersCount: z.number().meta({ example: 2 }),
  followingCount: z.number().meta({ example: 4 }),
  mediaReviewsCount: z.number().meta({ example: 3 }),
  mediaListLikesCount: z.number().meta({ example: 7 }),
  mediaListViewsCount: z.number().meta({ example: 15 }),
  tvEpisodeWatchesCount: z.number().meta({ example: 120 }),
  dataImportsCount: z.number().meta({ example: 1 }),
  recommendationSessionsCount: z.number().meta({ example: 2 }),
  recommendationTotalTokens: z.number().meta({ example: 14500 }),
  bansCount: z.number().meta({ example: 0 }),
})

const managedUserActivitySchema = z.object({
  lastSeenAt: zDateTimeString.nullable().meta({ format: "date-time", example: "2026-04-28T12:34:56.000Z" }),
  lastMutatedAt: zDateTimeString.nullable().meta({ format: "date-time", example: "2026-04-28T12:30:00.000Z" }),
  activeDaysCount: z.number().meta({ example: 14 }),
})

const managedUserSchema = UserDto.schema.pick({
  id: true,
  name: true,
  image: true,
  roles: true,
  email: true,
  signUpMethod: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  isBanned: z.boolean().meta({ example: false }),
  entities: managedUserEntitiesStatsSchema,
  activity: managedUserActivitySchema,
})

const managedUserPaginatedSchema = z.object({
  items: z.array(managedUserSchema),
  totalCount: z.number().meta({ example: 25 }),
})

export class UserPublicDto extends createZodDto(userPublicSchema) {}
export class ManagedUserDto extends createZodDto(managedUserSchema) {}
export class ManagedUserPaginatedDto extends createZodDto(managedUserPaginatedSchema) {}
