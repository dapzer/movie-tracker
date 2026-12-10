import type { GenerateMediaListRecommendationsBodyType, MediaItemStatusNameEnum, MediaListUpdateBodyType } from "@movie-tracker/types"

export interface MediaListsGetApiTypes {
  userId?: string
}

export type MediaListUpdateApiTypes = MediaListUpdateBodyType

export interface MediaListCreateCloneApiTypes {
  selectedStatuses: MediaItemStatusNameEnum[]
  title: string
  isKeepStatus: boolean
}

export type MediaListGenerateRecommendationsApiTypes = GenerateMediaListRecommendationsBodyType
