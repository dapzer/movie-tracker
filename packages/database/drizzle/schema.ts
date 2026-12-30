import {
  DataImportRawResultType,
  MediaDetailsGenres,
  MediaDetailsInfoType,
  MediaItemSiteToViewType,
  NotificationMetaType,
} from "@movie-tracker/types"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

export const dataImportSourceEnum = pgEnum("DataImportSourceEnum", ["letterboxd", "trakt"])
export const dataImportStatusEnum = pgEnum("DataImportStatusEnum", ["PENDING", "PROCESSING", "COMPLETED", "FAILED"])
export const mediaListAccessLevelEnum = pgEnum("MediaListAccessLevelEnum", ["PUBLIC", "URL", "PRIVATE"])
export const mediaTypeEnum = pgEnum("MediaTypeEnum", ["movie", "tv"])
export const notificationTypeEnum = pgEnum("NotificationTypeEnum", ["MEDIA_LIST_LIKE", "USER_FOLLOW", "MEDIA_RELEASE", "MEDIA_STATUS_UPDATE", "MEDIA_REVIEW_MODERATION_UPDATE", "USER_BAN_CREATED", "USER_BAN_REVOKED"])
export const signUpMethodEnum = pgEnum("SignUpMethodEnum", ["EMAIL", "GOOGLE", "GITHUB", "VK", "YANDEX"])
export const statusNameEnum = pgEnum("StatusNameEnum", ["VIEWED", "WATCHING_NOW", "NOT_VIEWED", "WAIT_NEW_PART"])
export const userBanReasonEnum = pgEnum("UserBanReasonEnum", ["SPAM", "TOXICITY", "MSFW", "FRAUD", "OTHER"])
export const userMediaRatingsAccessLevelEnum = pgEnum("UserMediaRatingsAccessLevelEnum", ["PUBLIC", "PRIVATE"])
export const userRoleEnum = pgEnum("UserRoleEnum", ["ADMIN", "USER"])
export const mediaReviewStatusEnum = pgEnum("MediaReviewStatusEnum", [
  "DRAFT",
  "PENDING",
  "PUBLISHED",
  "REMOVED",
  "DELETED",
])
export const mediaReviewModerationReasonEnum = pgEnum("MediaReviewModerationReasonEnum", [
  "OFF_TOPIC",
  "SPAM",
  "TOXICITY",
  "LOW_EFFORT_JUNK",
  "OTHER",
])
export const mediaReviewModerationActionEnum = pgEnum("MediaReviewModerationActionEnum", [
  "APPROVED",
  "APPROVED_WITH_SPOILER_MARK",
  "CHANGES_REQUESTED",
  "REJECTED",
])

export const sessions = pgTable("sessions", {
  id: text().primaryKey().notNull(),
  sid: text().notNull().unique(),
  data: text().notNull(),
  expiresAt: timestamp({ precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
})

export const users = pgTable("users", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  name: text(),
  email: text(),
  image: text(),
  roles: userRoleEnum("roles").array().default(["USER"]).notNull(),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date()),
  isEmailVerified: boolean("is_email_verified").default(false).notNull(),
  password: text(),
  signUpMethod: signUpMethodEnum("sign_up_method").notNull(),
  mediaRatingsAccessLevel: userMediaRatingsAccessLevelEnum("media_ratings_access_level").default("PUBLIC").notNull(),
}, table => [
  uniqueIndex("users_email_lower_unique").on(sql`lower(${table.email})`),
  index("users_created_at_idx").on(table.createdAt),
])

export const userBans = pgTable("user_bans", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  issuedBy: uuid("issued_by").references(() => users.id, { onUpdate: "cascade", onDelete: "set null" }),
  reason: userBanReasonEnum("reason").notNull(),
  comment: text(),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  revokedAt: timestamp("revoked_at", { precision: 3, mode: "date", withTimezone: true }),
  revokedBy: uuid("revoked_by").references(() => users.id, { onUpdate: "cascade", onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { precision: 3, mode: "date", withTimezone: true }),
}, table => [
  index("user_bans_user_id_idx").on(table.userId),
])

export const accounts = pgTable("accounts", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  type: text().notNull(),
  provider: text().notNull(),
  providerAccountId: text("provider_account_id").notNull(),
  refreshToken: text("refresh_token"),
  accessToken: text("access_token"),
  expiresAt: integer("expires_at"),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date()),
}, table => [
  uniqueIndex("accounts_provider_provider_account_id_key").on(table.provider, table.providerAccountId),
])

export const mediaDetails = pgTable("media_details", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  mediaId: integer("media_id").notNull(),
  mediaType: mediaTypeEnum("media_type").notNull(),
  score: numeric({ precision: 65, scale: 30 }),
  status: text(),
  releaseDate: text("release_date"),
  duration: integer(),
  genres: integer().array().default([]).notNull().$type<MediaDetailsGenres>(),
  en: jsonb().notNull().$type<MediaDetailsInfoType>(),
  ru: jsonb().notNull().$type<MediaDetailsInfoType>(),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date()),
}, table => [
  uniqueIndex("media_details_media_id_media_type_key").on(table.mediaId, table.mediaType),
])

export const mediaLists = pgTable("media_lists", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  humanFriendlyId: text("human_friendly_id").notNull().unique(),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  title: text(),
  isSystem: boolean("is_system").default(false).notNull(),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date()),
  description: text(),
  accessLevel: mediaListAccessLevelEnum("access_level").default("PRIVATE").notNull(),
}, table => [
  index("media_lists_user_id_idx").on(table.userId),
])

export const mediaItems = pgTable("media_items", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  mediaId: integer("media_id").notNull(),
  mediaType: mediaTypeEnum("media_type").notNull(),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date()),
  mediaListId: uuid("media_list_id").notNull().references(() => mediaLists.id, { onUpdate: "cascade", onDelete: "cascade" }),
  mediaDetailsId: uuid("media_details_id").references(() => mediaDetails.id, { onUpdate: "cascade", onDelete: "set null" }),
}, table => [
  uniqueIndex("media_items_media_id_media_type_media_list_id_key").on(
    table.mediaId,
    table.mediaType,
    table.mediaListId,
  ),
  index("media_items_media_list_id_idx").on(table.mediaListId),
])
export const trackingData = pgTable("tracking_data", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  currentStatus: statusNameEnum("current_status").default("NOT_VIEWED").notNull(),
  note: text().default("").notNull(),
  sitesToView: jsonb("sites_to_view").default([]).notNull().$type<MediaItemSiteToViewType[]>(),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date()),
  mediaItemId: uuid("media_item_id").notNull().unique().references(() => mediaItems.id, { onUpdate: "cascade", onDelete: "cascade" }),
})

export const tvWatchCycles = pgTable("tv_watch_cycles", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  mediaItemId: uuid("media_item_id").notNull().references(() => mediaItems.id, { onUpdate: "cascade", onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  mediaId: integer("media_id").notNull(),
  cycleNumber: integer("cycle_number").notNull(),
  finishedAt: timestamp("finished_at", { precision: 3, mode: "date", withTimezone: true }),
  startedAt: timestamp("started_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("tv_watch_cycles_media_item_id_cycle_number_key").on(table.mediaItemId, table.cycleNumber),
  uniqueIndex("tv_watch_cycles_one_active_per_media_item")
    .on(table.mediaItemId)
    .where(sql`${table.finishedAt} is null`),
  index("tv_watch_cycles_user_id_media_id_idx").on(table.userId, table.mediaId),
])

export const tvEpisodeWatches = pgTable("tv_episode_watches", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  watchCycleId: uuid("watch_cycle_id").notNull().references(() => tvWatchCycles.id, { onUpdate: "cascade", onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  mediaId: integer("media_id").notNull(),
  mediaDetailsId: uuid("media_details_id").references(() => mediaDetails.id, { onUpdate: "cascade", onDelete: "set null" }),
  seasonNumber: integer("season_number").notNull(),
  episodeNumber: integer("episode_number").notNull(),
  rating: integer(),
  watchedAt: timestamp("watched_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("tv_episode_watches_cycle_season_episode_key").on(table.watchCycleId, table.seasonNumber, table.episodeNumber),
  index("tv_episode_watches_user_id_media_id_idx").on(table.userId, table.mediaId),
])

export const dataImports = pgTable("data_imports", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  source: dataImportSourceEnum("source").notNull(),
  status: dataImportStatusEnum("status").default("PENDING").notNull(),
  result: jsonb("result").notNull().$type<DataImportRawResultType>(),
  processedAt: timestamp("processed_at", { precision: 3, mode: "date", withTimezone: true }),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("data_imports_user_id_idx").on(table.userId),
])

export const recommendationSessions = pgTable("recommendation_sessions", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date()),
}, table => [
  index("recommendation_sessions_user_id_idx").on(table.userId),
])

export const mediaRecommendations = pgTable("media_recommendations", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  sessionId: uuid("session_id").notNull().references(() => recommendationSessions.id, { onUpdate: "cascade", onDelete: "cascade" }),
  mediaId: integer("media_id").notNull(),
  mediaDetailsId: uuid("media_details_id").notNull().references(() => mediaDetails.id, { onUpdate: "cascade", onDelete: "cascade" }),
  mediaType: mediaTypeEnum("media_type").notNull(),
  reason: text().notNull(),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("media_recommendations_session_media_identity_key").on(
    table.sessionId,
    table.mediaType,
    table.mediaId,
  ),
])

export const recommendationTokenUsages = pgTable("recommendation_token_usages", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  sessionId: uuid("session_id").notNull().references(() => recommendationSessions.id, { onUpdate: "cascade", onDelete: "cascade" }),
  provider: text().notNull(),
  model: text().notNull(),
  promptTokens: integer("prompt_tokens").default(0).notNull(),
  cachedTokens: integer("cached_tokens").default(0).notNull(),
  completionTokens: integer("completion_tokens").default(0).notNull(),
  totalTokens: integer("total_tokens").default(0).notNull(),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("recommendation_token_usages_user_id_created_at_idx").on(table.userId, table.createdAt),
  index("recommendation_token_usages_session_id_idx").on(table.sessionId),
])

export const mediaListLikes = pgTable("media_list_likes", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  mediaListId: uuid("media_list_id").notNull().references(() => mediaLists.id, { onUpdate: "cascade", onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("media_list_likes_media_list_id_user_id_key").on(
    table.mediaListId,
    table.userId,
  ),
  index("media_list_likes_user_id_idx").on(table.userId),
])

export const mediaListViews = pgTable("media_list_views", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  mediaListId: uuid("media_list_id").notNull().references(() => mediaLists.id, { onUpdate: "cascade", onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date()),
}, table => [
  uniqueIndex("media_list_views_media_list_id_user_id_key").on(
    table.mediaListId,
    table.userId,
  ),
  index("media_list_views_user_id_idx").on(table.userId),
])

export const userFollows = pgTable("user_follows", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  followerId: uuid("follower_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  followingId: uuid("following_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("user_follows_follower_id_following_id_key").on(
    table.followerId,
    table.followingId,
  ),
  index("user_follows_following_id_idx").on(table.followingId),
])

export const mediaRatings = pgTable("media_ratings", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  mediaId: integer("media_id").notNull(),
  mediaType: mediaTypeEnum("media_type").notNull(),
  rating: integer().notNull(),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date()),
  mediaDetailsId: uuid("media_details_id").references(() => mediaDetails.id, { onUpdate: "cascade", onDelete: "set null" }),
}, table => [
  uniqueIndex("media_ratings_media_id_media_type_user_id_key").on(
    table.mediaId,
    table.mediaType,
    table.userId,
  ),
  index("media_ratings_user_id_idx").on(table.userId),
])

export const releaseSubscriptions = pgTable("release_subscriptions", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  mediaDetailsId: uuid("media_details_id").references(() => mediaDetails.id, { onUpdate: "cascade", onDelete: "set null" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  completedAt: timestamp("completed_at", { precision: 3, mode: "date", withTimezone: true }),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  lastReleasedAt: timestamp("last_released_at", { precision: 3, mode: "date", withTimezone: true }),
  mediaId: integer("media_id").notNull(),
  mediaType: mediaTypeEnum("media_type").notNull(),
}, table => [
  uniqueIndex("release_subscriptions_media_id_media_type_user_id_key").on(
    table.mediaId,
    table.mediaType,
    table.userId,
  ),
  index("release_subscriptions_user_id_idx").on(table.userId),
])

export const notifications = pgTable("notifications", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  userId: uuid("user_id").references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  type: notificationTypeEnum().notNull(),
  meta: jsonb().notNull().$type<Omit<NotificationMetaType, "type">>(),
  readAt: timestamp("read_at", { precision: 3, mode: "date", withTimezone: true }),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("notifications_meta_idx")
    .using("hash", table.meta),
])

export const mediaReviews = pgTable("media_reviews", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  mediaId: integer("media_id").notNull(),
  mediaType: mediaTypeEnum("media_type").notNull(),
  mediaDetailsId: uuid("media_details_id").references(() => mediaDetails.id, {
    onUpdate: "cascade",
    onDelete: "set null",
  }),
  title: text(),
  content: text().notNull(),
  isSpoiler: boolean("is_spoiler").default(false).notNull(),
  status: mediaReviewStatusEnum("status").default("DRAFT").notNull(),
  publishedAt: timestamp("published_at", { precision: 3, mode: "date", withTimezone: true }),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", {
    precision: 3,
    mode: "date",
    withTimezone: true,
  }).defaultNow().notNull().$onUpdate(() => new Date()),
}, table => [
  uniqueIndex(
    "media_reviews_media_id_media_type_user_id_key",
  ).on(table.mediaId, table.mediaType, table.userId).where(sql`${table.status} != 'DELETED'`),
  index("media_reviews_user_id_idx").on(table.userId),
])

export const mediaReviewsModerationLogs = pgTable("media_reviews_moderation_logs", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  mediaReviewId: uuid("media_review_id").notNull().references(() => mediaReviews.id, { onUpdate: "cascade", onDelete: "cascade" }),
  moderatorId: uuid("moderator_id").references(() => users.id, { onUpdate: "cascade", onDelete: "set null" }),
  action: mediaReviewModerationActionEnum("action").notNull(),
  reason: mediaReviewModerationReasonEnum("reason"),
  comment: text(),
  reviewTitleSnapshot: text("review_title_snapshot"),
  reviewContentSnapshot: text("review_content_snapshot").notNull(),
  reviewIsSpoilerSnapshot: boolean("review_is_spoiler_snapshot").notNull(),
  createdAt: timestamp("created_at").notNull(),
}, table => [
  check(
    "media_reviews_moderation_logs_reason_required_if_rejected",
    sql`(${table.action} NOT IN ('REJECTED', 'CHANGES_REQUESTED')) OR (${table.reason} IS NOT NULL)`,
  ),
])

export const mediaReviewLikes = pgTable("media_review_likes", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  mediaId: integer("media_id").notNull(),
  mediaType: mediaTypeEnum("media_type").notNull(),
  mediaDetailsId: uuid("media_details_id").references(() => mediaDetails.id, {
    onUpdate: "cascade",
    onDelete: "set null",
  }),
  mediaReviewId: uuid("media_review_id").notNull().references(() => mediaReviews.id, {
    onUpdate: "cascade",
    onDelete: "cascade",
  }),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("media_review_likes_media_review_id_user_id_key").on(
    table.mediaReviewId,
    table.userId,
  ),
])

export const mediaReviewDislikes = pgTable("media_review_dislikes", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onUpdate: "cascade", onDelete: "cascade" }),
  mediaId: integer("media_id").notNull(),
  mediaType: mediaTypeEnum("media_type").notNull(),
  mediaDetailsId: uuid("media_details_id").references(() => mediaDetails.id, {
    onUpdate: "cascade",
    onDelete: "set null",
  }),
  mediaReviewId: uuid("media_review_id").notNull().references(() => mediaReviews.id, {
    onUpdate: "cascade",
    onDelete: "cascade",
  }),
  createdAt: timestamp("created_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex("media_review_dislikes_media_review_id_user_id_key").on(
    table.mediaReviewId,
    table.userId,
  ),
])

export const userDailyActivity = pgTable("user_daily_activity", {
  userId: uuid("user_id").notNull(),
  activityDate: date("activity_date", { mode: "string" }).notNull(),
  firstSeenAt: timestamp("first_seen_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  lastSeenAt: timestamp("last_seen_at", { precision: 3, mode: "date", withTimezone: true }).defaultNow().notNull(),
  lastMutatedAt: timestamp("last_mutated_at", { precision: 3, mode: "date", withTimezone: true }),
}, table => [
  primaryKey({ columns: [table.userId, table.activityDate] }),
  index("user_daily_activity_date_user_idx").on(table.activityDate, table.userId),
  index("user_daily_activity_date_user_mutated_idx")
    .on(table.activityDate, table.userId)
    .where(sql`${table.lastMutatedAt} is not null`),
])
