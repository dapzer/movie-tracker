import type { SQL } from "drizzle-orm"
import {
  dataImports,
  mediaItems,
  mediaListLikes,
  mediaLists,
  mediaListViews,
  mediaRatings,
  mediaReviews,
  recommendationSessions,
  recommendationTokenUsages,
  releaseSubscriptions,
  tvEpisodeWatches,
  userBans,
  userDailyActivity,
  userFollows,
  users,
} from "@movie-tracker/database"
import { and, desc, eq, inArray, sql } from "@movie-tracker/database/drizzle"
import {
  ManagedUserActivityType,
  ManagedUserEntitiesStatsType,
  ManagedUserType,
  MediaReviewStatus,
  SignUpMethodEnum,
  UserMediaRatingsAccessLevelEnum,
  UserRoleEnum,
  UserType,
} from "@movie-tracker/types"
import { Injectable } from "@nestjs/common"
import { count, exists, gt, isNull, max, ne, or } from "drizzle-orm"
import { UserRepositoryInterface } from "@/repositories/user/UserRepositoryInterface"
import { DrizzleService } from "@/services/drizzle/drizzle.service"

type UserRow = typeof users.$inferSelect
type ManagedUserRow = Pick<
  UserRow,
  "id" | "name" | "email" | "image" | "roles" | "signUpMethod" | "createdAt" | "updatedAt"
>

@Injectable()
export class DrizzleUserRepository implements UserRepositoryInterface {
  constructor(private readonly drizzle: DrizzleService) {}

  private convertToInterface(user?: UserRow | null): UserType | null {
    if (!user) {
      return null
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      signUpMethod: SignUpMethodEnum[user.signUpMethod],
      isEmailVerified: user.isEmailVerified,
      password: user.password,
      roles: user.roles.map(el => UserRoleEnum[el]),
      mediaRatingsAccessLevel: UserMediaRatingsAccessLevelEnum[user.mediaRatingsAccessLevel],
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    }
  }

  private convertToManagedInterface(args: {
    user: ManagedUserRow
    isBanned: boolean
    entities: ManagedUserEntitiesStatsType
    activity: ManagedUserActivityType
  }): ManagedUserType {
    return {
      id: args.user.id,
      name: args.user.name,
      email: args.user.email,
      image: args.user.image,
      roles: args.user.roles.map(el => UserRoleEnum[el]),
      signUpMethod: SignUpMethodEnum[args.user.signUpMethod],
      createdAt: args.user.createdAt,
      updatedAt: args.user.updatedAt,
      isBanned: args.isBanned,
      entities: args.entities,
      activity: args.activity,
    }
  }

  private getSearchCondition(searchTerm?: string): SQL | undefined {
    const normalizedSearch = searchTerm?.trim().toLowerCase()
    if (!normalizedSearch) {
      return undefined
    }

    return or(
      sql`lower(cast(${users.id} as text)) like ${`%${normalizedSearch}%`}`,
      sql`lower(${users.name}) like ${`%${normalizedSearch}%`}`,
    )
  }

  async getList(args: Parameters<UserRepositoryInterface["getList"]>[0]) {
    const dateNow = new Date()
    const searchCondition = this.getSearchCondition(args.searchTerm)

    const pagedUsers = this.drizzle.client.$with("paged_users").as(
      this.drizzle.client
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          image: users.image,
          roles: users.roles,
          signUpMethod: users.signUpMethod,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
          isBanned: exists(
            this.drizzle.client
              .select({ id: userBans.id })
              .from(userBans)
              .where(and(
                eq(userBans.userId, users.id),
                isNull(userBans.revokedAt),
                or(
                  isNull(userBans.expiresAt),
                  gt(userBans.expiresAt, dateNow),
                ),
              ))
              .limit(1),
          ).mapWith(Boolean).as("is_banned"),
        })
        .from(users)
        .where(searchCondition)
        .orderBy(desc(users.createdAt))
        .limit(args.limit)
        .offset(args.offset),
    )

    const pagedUserIds = this.drizzle.client
      .select({ id: pagedUsers.id })
      .from(pagedUsers)

    const mediaListsStats = this.drizzle.client
      .select({
        userId: mediaLists.userId,
        totalCount: count().as("media_list_count"),
        publicCount: sql<number>`count(*) filter (where ${mediaLists.accessLevel} = 'PUBLIC')::int`.as("public_media_list_count"),
      })
      .from(mediaLists)
      .where(inArray(mediaLists.userId, pagedUserIds))
      .groupBy(mediaLists.userId)
      .as("media_lists_stats")

    const mediaItemsStats = this.drizzle.client
      .select({
        userId: mediaLists.userId,
        count: count(mediaItems.id).as("media_items_count"),
      })
      .from(mediaItems)
      .innerJoin(mediaLists, eq(mediaItems.mediaListId, mediaLists.id))
      .where(inArray(mediaLists.userId, pagedUserIds))
      .groupBy(mediaLists.userId)
      .as("media_items_stats")

    const mediaRatingsStats = this.drizzle.client
      .select({
        userId: mediaRatings.userId,
        count: count().as("media_ratings_count"),
      })
      .from(mediaRatings)
      .where(inArray(mediaRatings.userId, pagedUserIds))
      .groupBy(mediaRatings.userId)
      .as("media_ratings_stats")

    const releaseSubscriptionsStats = this.drizzle.client
      .select({
        userId: releaseSubscriptions.userId,
        count: count().as("release_subscriptions_count"),
      })
      .from(releaseSubscriptions)
      .where(inArray(releaseSubscriptions.userId, pagedUserIds))
      .groupBy(releaseSubscriptions.userId)
      .as("release_subscriptions_stats")

    const followersStats = this.drizzle.client
      .select({
        userId: userFollows.followingId,
        count: count().as("followers_count"),
      })
      .from(userFollows)
      .where(inArray(userFollows.followingId, pagedUserIds))
      .groupBy(userFollows.followingId)
      .as("followers_stats")

    const followingStats = this.drizzle.client
      .select({
        userId: userFollows.followerId,
        count: count().as("following_count"),
      })
      .from(userFollows)
      .where(inArray(userFollows.followerId, pagedUserIds))
      .groupBy(userFollows.followerId)
      .as("following_stats")

    const mediaReviewsStats = this.drizzle.client
      .select({
        userId: mediaReviews.userId,
        count: count().as("media_reviews_count"),
      })
      .from(mediaReviews)
      .where(and(
        inArray(mediaReviews.userId, pagedUserIds),
        ne(mediaReviews.status, MediaReviewStatus.DELETED),
      ))
      .groupBy(mediaReviews.userId)
      .as("media_reviews_stats")

    const mediaListLikesStats = this.drizzle.client
      .select({
        userId: mediaListLikes.userId,
        count: count().as("media_list_likes_count"),
      })
      .from(mediaListLikes)
      .where(inArray(mediaListLikes.userId, pagedUserIds))
      .groupBy(mediaListLikes.userId)
      .as("media_list_likes_stats")

    const mediaListViewsStats = this.drizzle.client
      .select({
        userId: mediaListViews.userId,
        count: count().as("media_list_views_count"),
      })
      .from(mediaListViews)
      .where(inArray(mediaListViews.userId, pagedUserIds))
      .groupBy(mediaListViews.userId)
      .as("media_list_views_stats")

    const tvEpisodeWatchesStats = this.drizzle.client
      .select({
        userId: tvEpisodeWatches.userId,
        count: count().as("tv_episode_watches_count"),
      })
      .from(tvEpisodeWatches)
      .where(inArray(tvEpisodeWatches.userId, pagedUserIds))
      .groupBy(tvEpisodeWatches.userId)
      .as("tv_episode_watches_stats")

    const dataImportsStats = this.drizzle.client
      .select({
        userId: dataImports.userId,
        count: count().as("data_imports_count"),
      })
      .from(dataImports)
      .where(inArray(dataImports.userId, pagedUserIds))
      .groupBy(dataImports.userId)
      .as("data_imports_stats")

    const recommendationSessionsStats = this.drizzle.client
      .select({
        userId: recommendationSessions.userId,
        count: count().as("recommendation_sessions_count"),
      })
      .from(recommendationSessions)
      .where(inArray(recommendationSessions.userId, pagedUserIds))
      .groupBy(recommendationSessions.userId)
      .as("recommendation_sessions_stats")

    const recommendationTokensStats = this.drizzle.client
      .select({
        userId: recommendationTokenUsages.userId,
        totalTokens: sql<string>`coalesce(sum(${recommendationTokenUsages.totalTokens}), 0)::bigint`.as("recommendation_total_tokens"),
      })
      .from(recommendationTokenUsages)
      .where(inArray(recommendationTokenUsages.userId, pagedUserIds))
      .groupBy(recommendationTokenUsages.userId)
      .as("recommendation_tokens_stats")

    const userBansStats = this.drizzle.client
      .select({
        userId: userBans.userId,
        count: count().as("bans_count"),
      })
      .from(userBans)
      .where(inArray(userBans.userId, pagedUserIds))
      .groupBy(userBans.userId)
      .as("user_bans_stats")

    const dailyActivityStats = this.drizzle.client
      .select({
        userId: userDailyActivity.userId,
        lastSeenAt: max(userDailyActivity.lastSeenAt).as("last_seen_at"),
        lastMutatedAt: max(userDailyActivity.lastMutatedAt).as("last_mutated_at"),
        activeDaysCount: count().as("active_days_count"),
      })
      .from(userDailyActivity)
      .where(inArray(userDailyActivity.userId, pagedUserIds))
      .groupBy(userDailyActivity.userId)
      .as("daily_activity_stats")

    const [items, [totalCountResult]] = await Promise.all([
      this.drizzle.client
        .with(pagedUsers)
        .select({
          id: pagedUsers.id,
          name: pagedUsers.name,
          email: pagedUsers.email,
          image: pagedUsers.image,
          roles: pagedUsers.roles,
          signUpMethod: pagedUsers.signUpMethod,
          createdAt: pagedUsers.createdAt,
          updatedAt: pagedUsers.updatedAt,
          isBanned: pagedUsers.isBanned,
          mediaListCount: mediaListsStats.totalCount,
          publicMediaListCount: mediaListsStats.publicCount,
          mediaItemsCount: mediaItemsStats.count,
          mediaRatingsCount: mediaRatingsStats.count,
          releaseSubscriptionsCount: releaseSubscriptionsStats.count,
          followersCount: followersStats.count,
          followingCount: followingStats.count,
          mediaReviewsCount: mediaReviewsStats.count,
          mediaListLikesCount: mediaListLikesStats.count,
          mediaListViewsCount: mediaListViewsStats.count,
          tvEpisodeWatchesCount: tvEpisodeWatchesStats.count,
          dataImportsCount: dataImportsStats.count,
          recommendationSessionsCount: recommendationSessionsStats.count,
          recommendationTotalTokens: recommendationTokensStats.totalTokens,
          bansCount: userBansStats.count,
          lastSeenAt: dailyActivityStats.lastSeenAt,
          lastMutatedAt: dailyActivityStats.lastMutatedAt,
          activeDaysCount: dailyActivityStats.activeDaysCount,
        })
        .from(pagedUsers)
        .leftJoin(mediaListsStats, eq(mediaListsStats.userId, pagedUsers.id))
        .leftJoin(mediaItemsStats, eq(mediaItemsStats.userId, pagedUsers.id))
        .leftJoin(mediaRatingsStats, eq(mediaRatingsStats.userId, pagedUsers.id))
        .leftJoin(releaseSubscriptionsStats, eq(releaseSubscriptionsStats.userId, pagedUsers.id))
        .leftJoin(followersStats, eq(followersStats.userId, pagedUsers.id))
        .leftJoin(followingStats, eq(followingStats.userId, pagedUsers.id))
        .leftJoin(mediaReviewsStats, eq(mediaReviewsStats.userId, pagedUsers.id))
        .leftJoin(mediaListLikesStats, eq(mediaListLikesStats.userId, pagedUsers.id))
        .leftJoin(mediaListViewsStats, eq(mediaListViewsStats.userId, pagedUsers.id))
        .leftJoin(tvEpisodeWatchesStats, eq(tvEpisodeWatchesStats.userId, pagedUsers.id))
        .leftJoin(dataImportsStats, eq(dataImportsStats.userId, pagedUsers.id))
        .leftJoin(recommendationSessionsStats, eq(recommendationSessionsStats.userId, pagedUsers.id))
        .leftJoin(recommendationTokensStats, eq(recommendationTokensStats.userId, pagedUsers.id))
        .leftJoin(userBansStats, eq(userBansStats.userId, pagedUsers.id))
        .leftJoin(dailyActivityStats, eq(dailyActivityStats.userId, pagedUsers.id))
        .orderBy(desc(pagedUsers.createdAt)),
      this.drizzle.client
        .select({ count: count() })
        .from(users)
        .where(searchCondition),
    ])

    return {
      items: items.map(row => this.convertToManagedInterface({
        user: {
          id: row.id,
          name: row.name,
          email: row.email,
          image: row.image,
          roles: row.roles,
          signUpMethod: row.signUpMethod,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        },
        isBanned: row.isBanned,
        entities: {
          mediaListCount: Number(row.mediaListCount ?? 0),
          publicMediaListCount: Number(row.publicMediaListCount ?? 0),
          mediaItemsCount: Number(row.mediaItemsCount ?? 0),
          mediaRatingsCount: Number(row.mediaRatingsCount ?? 0),
          releaseSubscriptionsCount: Number(row.releaseSubscriptionsCount ?? 0),
          followersCount: Number(row.followersCount ?? 0),
          followingCount: Number(row.followingCount ?? 0),
          mediaReviewsCount: Number(row.mediaReviewsCount ?? 0),
          mediaListLikesCount: Number(row.mediaListLikesCount ?? 0),
          mediaListViewsCount: Number(row.mediaListViewsCount ?? 0),
          tvEpisodeWatchesCount: Number(row.tvEpisodeWatchesCount ?? 0),
          dataImportsCount: Number(row.dataImportsCount ?? 0),
          recommendationSessionsCount: Number(row.recommendationSessionsCount ?? 0),
          recommendationTotalTokens: Number(row.recommendationTotalTokens ?? 0),
          bansCount: Number(row.bansCount ?? 0),
        },
        activity: {
          lastSeenAt: row.lastSeenAt ? new Date(row.lastSeenAt) : null,
          lastMutatedAt: row.lastMutatedAt ? new Date(row.lastMutatedAt) : null,
          activeDaysCount: Number(row.activeDaysCount ?? 0),
        },
      })),
      totalCount: Number(totalCountResult?.count ?? 0),
    }
  }

  async getById(id: string) {
    const [user] = await this.drizzle.client
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1)

    return this.convertToInterface(user)
  }

  async getStatsById(id: string) {
    const [[mediaListCountResult], [mediaRatingsCountResult], [mediaListLikeCountResult], [mediaReviewsCountResult]] = await Promise.all([
      this.drizzle.client
        .select({ count: count() })
        .from(mediaLists)
        .where(and(
          eq(mediaLists.userId, id),
          eq(mediaLists.accessLevel, "PUBLIC"),
        )),
      this.drizzle.client
        .select({ count: count() })
        .from(mediaRatings)
        .where(eq(mediaRatings.userId, id)),
      this.drizzle.client
        .select({ count: count() })
        .from(mediaListLikes)
        .where(eq(mediaListLikes.userId, id)),
      this.drizzle.client
        .select({ count: count() })
        .from(mediaReviews)
        .where(and(
          eq(mediaReviews.userId, id),
          eq(mediaReviews.status, MediaReviewStatus.PUBLISHED),
        )),
    ])

    return {
      mediaListCount: mediaListCountResult?.count ?? 0,
      mediaRatingsCount: mediaRatingsCountResult?.count ?? 0,
      mediaListLikeCount: mediaListLikeCountResult?.count ?? 0,
      mediaReviewsCount: mediaReviewsCountResult?.count ?? 0,
    }
  }

  async getByEmail(email: string) {
    const [user] = await this.drizzle.client
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1)

    return this.convertToInterface(user)
  }

  async create(args: Parameters<UserRepositoryInterface["create"]>[0]) {
    const [user] = await this.drizzle.client
      .insert(users)
      .values(args.body)
      .returning()

    return this.convertToInterface(user)
  }

  async update(args: Parameters<UserRepositoryInterface["update"]>[0]) {
    const data: Record<string, unknown> = {}

    if (args.body.name !== undefined) {
      data.name = args.body.name
    }
    if (args.body.image !== undefined) {
      data.image = args.body.image
    }
    if (args.body.isEmailVerified !== undefined) {
      data.isEmailVerified = args.body.isEmailVerified
    }
    if (args.body.password !== undefined) {
      data.password = args.body.password
    }
    if (args.body.email !== undefined) {
      data.email = args.body.email
    }
    if (args.body.mediaRatingsAccessLevel !== undefined) {
      data.mediaRatingsAccessLevel = args.body.mediaRatingsAccessLevel
    }

    const [user] = await this.drizzle.client
      .update(users)
      .set(data)
      .where(eq(users.id, args.id))
      .returning()

    return this.convertToInterface(user)
  }

  async delete(id: string) {
    const [user] = await this.drizzle.client
      .delete(users)
      .where(eq(users.id, id))
      .returning()

    return this.convertToInterface(user)
  }

  async getCount() {
    const [result] = await this.drizzle.client
      .select({ count: count() })
      .from(users)

    return result?.count ?? 0
  }
}
