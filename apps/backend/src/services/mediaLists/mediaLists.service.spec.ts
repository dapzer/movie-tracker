/* eslint-disable test/no-import-node-test -- Uses the existing Node/ts-node tooling without adding a test framework. */
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  MediaItemStatusNameEnum,
  MediaItemTrackingDataType,
  MediaItemType,
  MediaListType,
  MediaRatingType,
  MediaReview,
  MediaTypeEnum,
  RecommendationInputItemType,
} from "@movie-tracker/types"
import { MediaListsService } from "@/services/mediaLists/mediaLists.service"
import { RecommendationsService } from "@/services/recommendations/recommendations.service"
import {
  MediaListEmptyForRecommendationsError,
  MediaListRecommendationFiltersEmptyError,
  MediaListUnauthorizedError,
} from "@/shared/errors/mediaList"

const userId = "7e390f1e-b40d-4d0c-938f-cde5137ea995"
const mediaListId = "6a1baef2-fc36-4f9b-9364-c5b1723a57a4"
const sessionId = "f706fb7d-53ea-4b6a-a541-92d19ab5de30"

function createHarness(options: { empty?: boolean, ownerId?: string } = {}) {
  const mediaList = { id: mediaListId, userId: options.ownerId ?? userId } as MediaListType
  const mediaItems = options.empty
    ? []
    : [
        {
          id: "movie-item",
          mediaId: 1,
          mediaType: MediaTypeEnum.MOVIE,
          mediaDetails: {
            releaseDate: "1999-10-15",
            genres: [18, 80],
            en: { title: "Fight Club", originalTitle: "Fight Club" },
            ru: { title: "Бойцовский клуб", originalTitle: "Fight Club" },
          },
        },
        {
          id: "tv-item",
          mediaId: 1,
          mediaType: MediaTypeEnum.TV,
          mediaDetails: {
            releaseDate: "2017-12-01",
            genres: [18, 10765],
            en: { title: "Dark", originalTitle: "Dark" },
            ru: { title: "Тьма", originalTitle: "Dark" },
          },
        },
      ] as MediaItemType[]
  const ratings = [
    { mediaId: 1, mediaType: MediaTypeEnum.MOVIE, rating: 9 },
    { mediaId: 1, mediaType: MediaTypeEnum.TV, rating: 8 },
  ] as MediaRatingType[]
  const reviews = [
    { mediaId: 1, mediaType: MediaTypeEnum.MOVIE, content: "Unconventional and intense." },
    { mediaId: 1, mediaType: MediaTypeEnum.TV, content: "Complex mystery." },
  ] as MediaReview[]
  const tracking = [
    {
      mediaItemId: "movie-item",
      currentStatus: MediaItemStatusNameEnum.VIEWED,
      note: "More psychological stories.",
    },
    {
      mediaItemId: "tv-item",
      currentStatus: MediaItemStatusNameEnum.WATCHING_NOW,
      note: "Prefer complete series.",
    },
  ] as MediaItemTrackingDataType[]
  const trackingByMediaItemId = new Map(tracking.map(item => [item.mediaItemId, item]))
  const getByListIdCalls: Array<Record<string, unknown>> = []
  let getIdentifiersCallsCount = 0
  const trackingQueryItemIds: string[][] = []

  const calls: Array<{
    type: string
    args: {
      items: RecommendationInputItemType[]
      scope?: string
      excludeMediaItems?: Array<{ mediaId: number, mediaType: MediaTypeEnum }>
    }
  }> = []
  const limitCalls: Array<{ userId: string, scope: string }> = []
  const recommendationsService = {
    create: async (args) => {
      calls.push({ type: "create", args })
      return { sessionId, recommendations: [] }
    },
    refresh: async (args) => {
      calls.push({ type: "refresh", args })
      return { sessionId, recommendations: [] }
    },
    getLimit: async (args: { userId: string, scope: string }) => {
      limitCalls.push(args)
      return { limit: 5, remaining: 4, resetAt: "2026-12-11T20:15:00.000Z" }
    },
  } as unknown as RecommendationsService
  const service = new MediaListsService(
    { getById: async () => mediaList } as never,
    {
      getByListId: async (query: {
        statuses?: MediaItemStatusNameEnum[]
        mediaTypes?: MediaTypeEnum[]
        genres?: number[]
      }) => {
        getByListIdCalls.push(query)
        const filtered = mediaItems.filter((item) => {
          const matchesStatus = !query.statuses?.length
            || query.statuses.includes(trackingByMediaItemId.get(item.id)?.currentStatus)
          const matchesMediaType = !query.mediaTypes?.length || query.mediaTypes.includes(item.mediaType)
          const matchesGenre = !query.genres?.length
            || item.mediaDetails?.genres.some(genre => query.genres.includes(genre))
          return matchesStatus && matchesMediaType && matchesGenre
        })
        return { items: filtered, totalCount: filtered.length }
      },
      getMediaIdentifiersByListId: async () => {
        getIdentifiersCallsCount++
        return mediaItems.map(item => ({ mediaId: item.mediaId, mediaType: item.mediaType }))
      },
    } as never,
    { getByUserIdAndMediaIds: async () => ratings } as never,
    { getByUserIdAndMediaIds: async () => reviews } as never,
    {
      getByMediaItemIds: async (ids: string[]) => {
        trackingQueryItemIds.push(ids)
        return tracking.filter(item => ids.includes(item.mediaItemId))
      },
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    recommendationsService,
  )
  return {
    service,
    calls,
    limitCalls,
    getByListIdCalls,
    getIdentifiersCallsCount: () => getIdentifiersCallsCount,
    trackingQueryItemIds,
  }
}

describe("MediaListsService recommendations", () => {
  it("joins item details, ratings, review text, and notes by media type and item", async () => {
    const { service, calls, getIdentifiersCallsCount } = createHarness()

    const result = await service.generateRecommendations({ mediaListId, userId, count: 5 })

    assert.equal(result.sessionId, sessionId)
    assert.equal(getIdentifiersCallsCount(), 0)
    assert.equal(calls[0]?.type, "create")
    assert.equal(calls[0]?.args.scope, "media-list")
    assert.deepEqual(calls[0]?.args.excludeMediaItems, [
      { mediaId: 1, mediaType: MediaTypeEnum.MOVIE },
      { mediaId: 1, mediaType: MediaTypeEnum.TV },
    ])
    assert.deepEqual(calls[0]?.args.items, [
      {
        title: "Fight Club",
        originalTitle: "Fight Club",
        releaseYear: 1999,
        mediaType: MediaTypeEnum.MOVIE,
        rating: 9,
        review: "Unconventional and intense.",
        note: "More psychological stories.",
      },
      {
        title: "Dark",
        originalTitle: "Dark",
        releaseYear: 2017,
        mediaType: MediaTypeEnum.TV,
        rating: 8,
        review: "Complex mystery.",
        note: "Prefer complete series.",
      },
    ])
  })

  it("refreshes an existing session using the current list data", async () => {
    const { service, calls } = createHarness()

    await service.generateRecommendations({ mediaListId, userId, count: 5, sessionId })

    assert.equal(calls.length, 1)
    assert.equal(calls[0]?.type, "refresh")
    assert.equal(calls[0]?.args.items.length, 2)
  })

  it("passes status, media type, and genre filters to SQL selection and still excludes full list media items", async () => {
    const { service, calls, getByListIdCalls, getIdentifiersCallsCount, trackingQueryItemIds } = createHarness()

    await service.generateRecommendations({
      mediaListId,
      userId,
      count: 5,
      statuses: [MediaItemStatusNameEnum.VIEWED],
      mediaTypes: [MediaTypeEnum.MOVIE],
      genres: [80],
    })

    assert.equal(calls.length, 1)
    assert.equal(getIdentifiersCallsCount(), 1)
    assert.deepEqual(getByListIdCalls[0], {
      mediaListId,
      withoutLimit: true,
      statuses: [MediaItemStatusNameEnum.VIEWED],
      mediaTypes: [MediaTypeEnum.MOVIE],
      genres: [80],
    })
    assert.deepEqual(trackingQueryItemIds, [["movie-item"]])
    assert.deepEqual(calls[0]?.args.items.map(item => item.title), ["Fight Club"])
    assert.deepEqual(calls[0]?.args.excludeMediaItems, [
      { mediaId: 1, mediaType: MediaTypeEnum.MOVIE },
      { mediaId: 1, mediaType: MediaTypeEnum.TV },
    ])
  })

  it("treats empty source filters as no restriction", async () => {
    const { service, calls, getIdentifiersCallsCount } = createHarness()

    await service.generateRecommendations({
      mediaListId,
      userId,
      count: 5,
      statuses: [],
      mediaTypes: [],
      genres: [],
    })

    assert.equal(getIdentifiersCallsCount(), 0)
    assert.equal(calls[0]?.args.items.length, 2)
  })

  it("rejects source filters that match no media list items", async () => {
    const { service, calls, trackingQueryItemIds } = createHarness()

    await assert.rejects(
      service.generateRecommendations({
        mediaListId,
        userId,
        count: 5,
        statuses: [MediaItemStatusNameEnum.WAIT_NEW_PART],
      }),
      (error: unknown) => error instanceof MediaListRecommendationFiltersEmptyError
        && error.mediaListId === mediaListId,
    )
    assert.equal(calls.length, 0)
    assert.equal(trackingQueryItemIds.length, 0)
  })

  it("allows only the media list owner to generate recommendations", async () => {
    const { service, calls } = createHarness({ ownerId: "another-user" })

    await assert.rejects(
      service.generateRecommendations({ mediaListId, userId, count: 5 }),
      MediaListUnauthorizedError,
    )
    assert.equal(calls.length, 0)
  })

  it("rejects an empty media list", async () => {
    const { service, calls } = createHarness({ empty: true })

    await assert.rejects(
      service.generateRecommendations({ mediaListId, userId, count: 5 }),
      MediaListEmptyForRecommendationsError,
    )
    assert.equal(calls.length, 0)
  })

  it("delegates recommendations limit lookup with the media-list scope for the list owner", async () => {
    const { service, limitCalls } = createHarness()

    const result = await service.getRecommendationsLimit({
      mediaListId,
      userId,
    })

    assert.deepEqual(limitCalls, [{ userId, scope: "media-list" }])
    assert.equal(result.limit, 5)
    assert.equal(result.remaining, 4)
  })

  it("rejects recommendations limit lookup for non-owners", async () => {
    const { service, limitCalls } = createHarness({ ownerId: "another-user" })

    await assert.rejects(
      service.getRecommendationsLimit({
        mediaListId,
        userId,
      }),
      MediaListUnauthorizedError,
    )
    assert.equal(limitCalls.length, 0)
  })
})
