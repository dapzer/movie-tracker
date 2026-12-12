import {
  GetMediaItemsByListIdQueries,
  MediaItemsByListIdResponseType,
  MediaItemsCountByStatusQueries,
  MediaItemsCountByStatusType,
  MediaItemStatusNameEnum,
  MediaItemTrackingDataType,
  MediaItemType,
  MediaItemWithTrackingDataType,
  MediaTypeEnum,
} from "@movie-tracker/types"

export const MediaItemRepositorySymbol = Symbol("MediaItemRepository")

export interface MediaItemRepositoryInterface {
  getAll: () => Promise<MediaItemType[]>

  getById: (id: string) => Promise<MediaItemType>

  getByIds: (ids: string[]) => Promise<MediaItemType[]>

  getByListId: (args: {
    mediaListId: string
    mediaItemOwnerUserId?: string
    withoutLimit?: boolean
    statuses?: MediaItemStatusNameEnum[]
  } & Omit<GetMediaItemsByListIdQueries, "mediaListId">) => Promise<MediaItemsByListIdResponseType>

  getMediaIdentifiersByListId: (args: {
    mediaListId: string
  }) => Promise<Array<{ mediaId: number, mediaType: MediaTypeEnum }>>

  getCountByListId: (args: {
    mediaListId: string
    mediaItemOwnerUserId?: string
  } & MediaItemsCountByStatusQueries) => Promise<MediaItemsCountByStatusType>

  getByUserId: (userId: string) => Promise<MediaItemType[]>

  create: (args: {
    mediaId: number
    mediaType: MediaTypeEnum
    mediaListId: string
    mediaDetailsId: string
    createdAt?: Date
    currentStatus?: MediaItemStatusNameEnum
  }) => Promise<MediaItemType>

  createMany: (args: Array<{
    mediaId: number
    mediaType: MediaTypeEnum
    mediaListId: string
    mediaDetailsId: string
    createdAt?: Date
    currentStatus?: MediaItemStatusNameEnum
    note?: string
  }>) => Promise<MediaItemType[]>

  createWithExistedData: (args: {
    mediaId: number
    mediaType: MediaTypeEnum
    mediaListId: string
    mediaDetailsId: string
    trackingData: Omit<
      MediaItemTrackingDataType,
      "id" | "updatedAt" | "createdAt" | "mediaItemId"
    >
    createdAt?: Date
  }) => Promise<MediaItemType>

  createWithExistedDataBulk: (args: Array<{
    mediaId: number
    mediaType: MediaTypeEnum
    mediaListId: string
    mediaDetailsId: string
    trackingData: Omit<
      MediaItemTrackingDataType,
      "id" | "updatedAt" | "createdAt" | "mediaItemId"
    >
    createdAt?: Date
  }>) => Promise<MediaItemType[]>

  getByMediaId: (args: {
    mediaId: number
    mediaType: MediaTypeEnum
    userId: string
  }) => Promise<MediaItemWithTrackingDataType[]>

  delete: (id: string) => Promise<MediaItemType>

  update: (args: {
    id: string
    data: Partial<Pick<MediaItemType, "mediaDetailsId" | "mediaListId">>
  }) => Promise<MediaItemType>

  updateMany: (args: Array<{
    id: string
    data: Partial<Pick<MediaItemType, "mediaDetailsId" | "mediaListId">>
  }>) => Promise<MediaItemType[]>

  deleteMany: (ids: string[]) => Promise<MediaItemType[]>

  getAllCount: () => Promise<number>
}
