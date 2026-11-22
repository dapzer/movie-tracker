import {
  CreateNotificationArgsType,
  MediaDetailsType,
  MediaDetailsUpdateProgressType,
  MediaTypeEnum,
  NotificationMediaReleaseEpisodeType,
  NotificationTypeEnum,
} from "@movie-tracker/types"
import { getMillisecondsFromMins } from "@movie-tracker/utils"
import { Inject, Injectable, Logger, OnModuleInit } from "@nestjs/common"
import { Cron } from "@nestjs/schedule"
import { getTmdbDetailApi, getTmdbDetailsWithSeasonsApi } from "@/api/tmdb/tmdbApi"
import { TmdbDetailsWithSeasonsResponseType } from "@/api/tmdb/tmdbApiTypes"
import {
  MediaDetailsRepositoryInterface,
  MediaDetailsRepositorySymbol,
} from "@/repositories/mediaDetails/MediaDetailsRepositoryInterface"
import {
  MediaItemRepositoryInterface,
  MediaItemRepositorySymbol,
} from "@/repositories/mediaItem/MediaItemRepositoryInterface"
import {
  MediaRatingRepositoryInterface,
  MediaRatingRepositorySymbol,
} from "@/repositories/mediaRating/MediaRatingRepositoryInterface"
import {
  ReleaseSubscriptionRepositoryInterface,
  ReleaseSubscriptionRepositorySymbol,
} from "@/repositories/releaseSubscription/ReleaseSubscriptionRepositoryInterface"
import { DrizzleService } from "@/services/drizzle/drizzle.service"
import { NotificationsService } from "@/services/notifications/notifications.service"
import { Redlock } from "@/services/redlock/redlock.decorator"
import {
  MediaDetailsNotFoundError,
  MediaDetailsUpdateFailedError,
  MediaItemsNotFoundError,
} from "@/shared/errors/mediaDetails"
import { convertArrayToChunks } from "@/shared/utils/convertArrayToChunks"
import { convertMediaDetailsToMediaDetailsInfo } from "@/shared/utils/convertMediaDetailsToMediaDetailsInfo"

interface NotificationType {
  subscriptionId: string
  body: CreateNotificationArgsType
}

type NotificationsToSendType = Record<MediaTypeEnum, NotificationType[]>

@Injectable()
export class MediaDetailsService implements OnModuleInit {
  private updatingProgress: MediaDetailsUpdateProgressType = {
    successfulUpdates: 0,
    failedUpdatesByApi: 0,
    failedUpdatesByDb: 0,
  }

  private notificationsToSend: NotificationsToSendType

  private readonly logger = new Logger("MediaDetailsService")

  constructor(
    @Inject(MediaDetailsRepositorySymbol)
    private mediaDetailsRepository: MediaDetailsRepositoryInterface,
    @Inject(MediaItemRepositorySymbol)
    private readonly mediaItemRepository: MediaItemRepositoryInterface,
    @Inject(MediaRatingRepositorySymbol)
    private readonly mediaRatingRepository: MediaRatingRepositoryInterface,
    @Inject(ReleaseSubscriptionRepositorySymbol)
    private readonly releaseSubscriptionRepository: ReleaseSubscriptionRepositoryInterface,
    private readonly notificationsService: NotificationsService,
    private readonly drizzleService: DrizzleService,
  ) {
    this.resetNotificationsToSend()
  }

  async onModuleInit() {
    // this.createOrUpdateAllMediaItemsDetails();
  }

  @Cron("0 8,16,0 * * *")
  @Redlock({
    key: "media-details-auto-update",
    ttl: getMillisecondsFromMins(45),
  })
  async autoUpdateAllMediaDetails() {
    await this.createOrUpdateAll()
  }

  private resetNotificationsToSend() {
    this.notificationsToSend = {
      tv: [],
      movie: [],
    }
  }

  private async getDetailsFromApi(
    mediaId: number,
    mediaType: MediaTypeEnum,
    language: string,
    rateLimitRetriesCount: number = 3,
  ): Promise<TmdbDetailsWithSeasonsResponseType | null> {
    const retries = { 429: rateLimitRetriesCount }

    if (mediaType === MediaTypeEnum.TV) {
      return getTmdbDetailsWithSeasonsApi({
        mediaId,
        mediaType,
        language,
      }, retries)
    }

    const details = await getTmdbDetailApi({
      mediaId,
      mediaType,
      language,
    }, retries)

    return { details }
  }

  private async getAllMediaDetails(mediaId: number, mediaType: MediaTypeEnum, rateLimitRetriesCount?: number) {
    try {
      const [ru, en] = await Promise.all([
        this.getDetailsFromApi(mediaId, mediaType, "ru", rateLimitRetriesCount),
        this.getDetailsFromApi(mediaId, mediaType, "en", rateLimitRetriesCount),
      ])

      return {
        ru,
        en,
      }
    }
    catch (error) {
      this.logger.warn({
        err: error,
        mediaId,
        mediaType,
      }, "Failed to get data from TMDB")

      return {
        ru: null,
        en: null,
      }
    }
  }

  private async handeSubscriptionNotifications(args: {
    mediaDetails: MediaDetailsType
    previousMediaDetails: MediaDetailsType | null
  }) {
    const subscriptions = await this.releaseSubscriptionRepository.getUncompletedByMediaDetailsId({
      mediaDetailsId: args.mediaDetails.id,
    })

    if (subscriptions.length === 0) {
      return
    }

    const statusChanged = args.previousMediaDetails?.status && args.mediaDetails.status !== args.previousMediaDetails?.status
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    for (const subscription of subscriptions) {
      let releaseChanged
      const releasedEpisodes: Array<NotificationMediaReleaseEpisodeType> = []

      if (args.mediaDetails.mediaType === MediaTypeEnum.TV) {
        for (const season of args.mediaDetails.en.seasons || []) {
          for (const episode of season.episodes || []) {
            if (episode.airDate) {
              const episodeAirDate = new Date(episode.airDate)
              const subscriptionUpdatedAt = new Date(subscription.lastReleasedAt || subscription.createdAt)

              const isAfterSubscription = episodeAirDate > subscriptionUpdatedAt
              const isNotLaterThanToday = episodeAirDate <= today

              if (isAfterSubscription && isNotLaterThanToday) {
                releasedEpisodes.push({
                  seasonNumber: season.seasonNumber,
                  episodeNumber: episode.episodeNumber,
                })

                if (!releaseChanged) {
                  releaseChanged = true
                }
              }

              if (!isNotLaterThanToday) {
                break
              }
            }
          }
        }
      }
      else {
        if (args.mediaDetails.releaseDate) {
          const releaseDate = new Date(args.mediaDetails.releaseDate)
          const subscriptionUpdatedAt = new Date(subscription.lastReleasedAt || subscription.createdAt)

          const isAfterSubscription = releaseDate > subscriptionUpdatedAt
          const isNotLaterThanToday = releaseDate <= today

          if (isAfterSubscription && isNotLaterThanToday) {
            releaseChanged = true
          }
        }
      }

      if (releaseChanged) {
        this.notificationsToSend[args.mediaDetails.mediaType].push({
          subscriptionId: subscription.id,
          body: {
            userId: subscription.userId,
            type: NotificationTypeEnum.MEDIA_RELEASE,
            meta: {
              mediaDetailsId: args.mediaDetails.id,
              ...(args.mediaDetails.mediaType === MediaTypeEnum.TV
                ? {
                    episodes: releasedEpisodes,
                  }
                : {}
              ),
            },
          },
        })
      }

      if (statusChanged && args.mediaDetails.mediaType === MediaTypeEnum.TV) {
        this.notificationsToSend[args.mediaDetails.mediaType].push({
          subscriptionId: subscription.id,
          body: {
            userId: subscription.userId,
            type: NotificationTypeEnum.MEDIA_STATUS_UPDATE,
            meta: {
              mediaDetailsId: args.mediaDetails.id,
              previousStatus: args.previousMediaDetails?.status || "",
              currentStatus: args.mediaDetails.status || "",
            },
          },
        })
      }
    }
  }

  private async sendNotifications() {
    const allNotifications = [
      ...this.notificationsToSend[MediaTypeEnum.MOVIE],
      ...this.notificationsToSend[MediaTypeEnum.TV],
    ]

    if (allNotifications.length > 0) {
      this.logger.log(`Sending ${allNotifications.length} notifications.`)
      try {
        await this.drizzleService.runInTransaction(async () => {
          await this.notificationsService.createBulk(allNotifications.map(el => el.body))
          await Promise.all(
            Object.entries(this.notificationsToSend).map(([mediaType, notifications]) => {
              return this.releaseSubscriptionRepository.updateManyByIds(
                {
                  ids: notifications.map(el => el.subscriptionId),
                  lastReleasedAt: new Date(),
                  completedAt: mediaType === MediaTypeEnum.MOVIE
                    ? new Date()
                    : undefined,
                },
              )
            }),
          )
        })
        this.resetNotificationsToSend()

        this.logger.log("Notifications sent successfully.")
      }
      catch (e) {
        this.logger.error({
          err: e,
          count: allNotifications.length,
        }, "Failed to send notifications")
      }
    }
  }

  async createOrUpdate(
    args: {
      mediaId: number
      mediaType: MediaTypeEnum
      currentDetails?: MediaDetailsType
      skipError?: boolean
      updateDetails?: boolean
      generateSubscriptionNotifications?: boolean
      rateLimitRetriesCount?: number
    },
  ) {
    let mediaDetailsItem: MediaDetailsType | null = args.currentDetails

    if (!mediaDetailsItem) {
      mediaDetailsItem = await this.mediaDetailsRepository.getByMediaData({
        mediaId: args.mediaId,
        mediaType: args.mediaType,
      })
    }

    if (!mediaDetailsItem || args.updateDetails) {
      const { ru, en } = await this.getAllMediaDetails(args.mediaId, args.mediaType, args.rateLimitRetriesCount)

      if (!ru || !en) {
        this.updatingProgress.failedUpdatesByApi += 1

        if (args.skipError) {
          return null
        }

        throw new MediaDetailsNotFoundError({ mediaId: args.mediaId, mediaType: args.mediaType })
      }

      try {
        const genres = en.details.genres?.map(el => el.id)
        if (!mediaDetailsItem) {
          mediaDetailsItem = await this.mediaDetailsRepository.create({
            mediaId: args.mediaId,
            mediaType: args.mediaType,
            score: en?.details?.vote_average || 0,
            genres,
            status: en.details.status,
            releaseDate: en.details.release_date || en.details.first_air_date,
            duration: en.details.runtime || en.details.episode_run_time?.[0],
            ru: convertMediaDetailsToMediaDetailsInfo(ru),
            en: convertMediaDetailsToMediaDetailsInfo(en),
          })
        }
        else if (args.updateDetails) {
          mediaDetailsItem = await this.mediaDetailsRepository.update({
            mediaId: args.mediaId,
            mediaType: args.mediaType,
            score: en?.details?.vote_average || 0,
            genres,
            status: en.details.status,
            releaseDate: en.details.release_date || en.details.first_air_date,
            duration: en.details.runtime,
            ru: convertMediaDetailsToMediaDetailsInfo(ru),
            en: convertMediaDetailsToMediaDetailsInfo(en),
          })
        }

        if (args.generateSubscriptionNotifications) {
          await this.handeSubscriptionNotifications({
            mediaDetails: mediaDetailsItem,
            previousMediaDetails: args.currentDetails,
          })
        }

        this.updatingProgress.successfulUpdates += 1

        return mediaDetailsItem
      }
      catch {
        this.updatingProgress.failedUpdatesByDb += 1

        if (args.skipError) {
          return null
        }

        throw new MediaDetailsUpdateFailedError({ mediaId: args.mediaId, mediaType: args.mediaType })
      }
    }
    else {
      return mediaDetailsItem
    }
  }

  async createOrUpdateAll() {
    const [mediaItems, mediaRatings, releaseSubscriptions, mediaDetails] = await Promise.all(
      [
        this.mediaItemRepository.getAll(),
        this.mediaRatingRepository.getAll(),
        this.releaseSubscriptionRepository.getAll(),
        this.mediaDetailsRepository.getAll(),
      ],
    )
    if (!mediaItems && !mediaRatings && !releaseSubscriptions) {
      throw new MediaItemsNotFoundError()
    }

    const uniqueMediaIdsWithTypes = [
      ...new Map(
        [
          ...mediaItems,
          ...mediaRatings,
          ...releaseSubscriptions,
        ].map(item => [
          `${item.mediaId}-${item.mediaType}`,
          {
            mediaId: item.mediaId,
            mediaType: item.mediaType,
            currentDetails: mediaDetails.find((el) => {
              return el.mediaId === item.mediaId && el.mediaType === item.mediaType
            }),
          },
        ]),
      ).values(),
    ]

    this.logger.log(`Starting media details update for ${uniqueMediaIdsWithTypes.length} media items.`)

    const chunks = convertArrayToChunks(uniqueMediaIdsWithTypes, 20)
    let iteration = 1
    this.updatingProgress = {
      successfulUpdates: 0,
      failedUpdatesByApi: 0,
      failedUpdatesByDb: 0,
    }

    for (const chunk of chunks) {
      const promiseArr = chunk.map((el) => {
        return this.createOrUpdate({
          mediaId: el.mediaId,
          mediaType: el.mediaType,
          currentDetails: el.currentDetails,
          skipError: true,
          generateSubscriptionNotifications: true,
          updateDetails: true,
        },
        )
      })

      await Promise.all(promiseArr)

      if (iteration < chunks.length) {
        iteration += 1
        await new Promise(resolve => setTimeout(resolve, 1000))
      }
    }

    this.logger.log(
      this.updatingProgress,
      `Media details update completed`,
    )

    await this.sendNotifications()

    return this.updatingProgress
  }
}
