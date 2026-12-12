import { mediaDetails, mediaRatings, mediaRecommendations, recommendationSessions } from "@movie-tracker/database"
import { and, asc, eq, sql } from "@movie-tracker/database/drizzle"
import {
  MediaDetailsType,
  MediaRatingType,
  MediaTypeEnum,
  RecommendationSessionType,
  StoredRecommendationType,
} from "@movie-tracker/types"
import { Injectable } from "@nestjs/common"
import { RecommendationRepositoryInterface } from "@/repositories/recommendation/RecommendationRepositoryInterface"
import { DrizzleService } from "@/services/drizzle/drizzle.service"
import { InternalError } from "@/shared/errors/core"
import { parseReleaseYear } from "@/shared/utils/parseReleaseYear"

type RecommendationSessionRow = typeof recommendationSessions.$inferSelect
type MediaRecommendationRow = typeof mediaRecommendations.$inferSelect
type MediaDetailsRow = typeof mediaDetails.$inferSelect
type MediaRatingRow = typeof mediaRatings.$inferSelect

@Injectable()
export class DrizzleRecommendationRepository implements RecommendationRepositoryInterface {
  constructor(private readonly drizzle: DrizzleService) {}

  private convertSessionToInterface(row: RecommendationSessionRow): RecommendationSessionType {
    return {
      id: row.id,
      userId: row.userId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }

  private convertMediaDetailsToInterface(row: MediaDetailsRow): MediaDetailsType {
    return {
      id: row.id,
      mediaId: row.mediaId,
      mediaType: MediaTypeEnum[row.mediaType.toUpperCase() as keyof typeof MediaTypeEnum],
      score: row.score ? Number(row.score) : 0,
      releaseDate: row.releaseDate || undefined,
      duration: row.duration ?? undefined,
      status: row.status,
      genres: row.genres,
      en: row.en,
      ru: row.ru,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }

  private convertMediaRatingToInterface(row?: MediaRatingRow | null): MediaRatingType | undefined {
    if (!row) {
      return undefined
    }

    return {
      id: row.id,
      userId: row.userId,
      mediaId: row.mediaId,
      mediaType: MediaTypeEnum[row.mediaType.toUpperCase() as keyof typeof MediaTypeEnum],
      rating: row.rating,
      mediaDetailsId: row.mediaDetailsId ?? "",
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }

  private convertRecommendationToInterface(args: {
    recommendation: MediaRecommendationRow
    mediaDetails: MediaDetailsRow
    mediaRating?: MediaRatingRow | null
  }): StoredRecommendationType {
    const details = this.convertMediaDetailsToInterface(args.mediaDetails)
    const mediaRating = this.convertMediaRatingToInterface(args.mediaRating)
    return {
      id: args.recommendation.id,
      sessionId: args.recommendation.sessionId,
      mediaId: args.recommendation.mediaId,
      mediaDetailsId: args.recommendation.mediaDetailsId,
      mediaType: MediaTypeEnum[args.recommendation.mediaType.toUpperCase() as keyof typeof MediaTypeEnum],
      title: details.en.title || details.ru.title,
      releaseYear: parseReleaseYear(details.releaseDate) ?? 0,
      reason: args.recommendation.reason,
      mediaDetails: details,
      ...(mediaRating ? { mediaRating } : {}),
      createdAt: args.recommendation.createdAt,
    }
  }

  async createSession(args: Parameters<RecommendationRepositoryInterface["createSession"]>[0]) {
    const [session] = await this.drizzle.client
      .insert(recommendationSessions)
      .values({
        ...(args.id ? { id: args.id } : {}),
        userId: args.userId,
      })
      .returning()

    return this.convertSessionToInterface(session)
  }

  async getSessionByIdAndUserId(args: Parameters<RecommendationRepositoryInterface["getSessionByIdAndUserId"]>[0]) {
    const [session] = await this.drizzle.client
      .select()
      .from(recommendationSessions)
      .where(and(
        eq(recommendationSessions.id, args.sessionId),
        eq(recommendationSessions.userId, args.userId),
      ))
      .limit(1)

    return session ? this.convertSessionToInterface(session) : undefined
  }

  async getRecommendationsBySessionId(sessionId: string, userId?: string) {
    const mediaRatingsJoinCondition = userId
      ? and(
          eq(mediaRatings.userId, userId),
          eq(mediaRatings.mediaId, mediaRecommendations.mediaId),
          eq(mediaRatings.mediaType, mediaRecommendations.mediaType),
        )
      : sql`false`

    const rows = await this.drizzle.client
      .select({
        recommendation: mediaRecommendations,
        mediaDetails,
        mediaRating: mediaRatings,
      })
      .from(mediaRecommendations)
      .innerJoin(mediaDetails, eq(mediaDetails.id, mediaRecommendations.mediaDetailsId))
      .leftJoin(mediaRatings, mediaRatingsJoinCondition)
      .where(eq(mediaRecommendations.sessionId, sessionId))
      .orderBy(asc(mediaRecommendations.createdAt), asc(mediaRecommendations.id))

    return rows.map(row => this.convertRecommendationToInterface(row))
  }

  async addRecommendations(args: Parameters<RecommendationRepositoryInterface["addRecommendations"]>[0]): Promise<void> {
    if (!args.recommendations.length) {
      return
    }

    await this.drizzle.runInTransaction(async () => {
      await this.drizzle.client
        .insert(mediaRecommendations)
        .values(args.recommendations.map((recommendation) => {
          if (!recommendation.mediaDetails) {
            throw new InternalError("Cannot store a recommendation without media details.")
          }

          return {
            sessionId: args.sessionId,
            mediaId: recommendation.mediaDetails.mediaId,
            mediaDetailsId: recommendation.mediaDetails.id,
            mediaType: recommendation.mediaType,
            reason: recommendation.reason,
          }
        }))

      await this.drizzle.client
        .update(recommendationSessions)
        .set({ updatedAt: new Date() })
        .where(eq(recommendationSessions.id, args.sessionId))
    })
  }
}
