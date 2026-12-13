import type { MediaListLikeType, MediaListRecommendationsLimitType, MediaListType, MediaListUpdateBodyType, RecommendationResponseType } from "@movie-tracker/types"
import type { RequestOptions } from "@movie-tracker/utils"
import type {
  MediaListCreateCloneApiTypes,
  MediaListGenerateRecommendationsApiTypes,
  MediaListsGetApiTypes,
  MediaListUpdateApiTypes,
} from "~/api/mediaLists/mediaListsApiTypes"
import { api } from "~/api/instance"

export async function getMediaListsApi(args?: MediaListsGetApiTypes, options?: RequestOptions) {
  return api.get<MediaListType[]>("media-lists", {
    ...options,
    params: {
      ...options?.params,
      userId: args?.userId,
    },
  })
}

export async function getMediaListsByIdApi(mediaListId: string, options?: RequestOptions) {
  return api.get<MediaListType>(`media-lists/${mediaListId}`, options)
}

export async function createMediaListsApi(body: MediaListUpdateBodyType) {
  return api.post("media-lists", body)
}

export async function createMediaListsCloneApi(id: string, body: MediaListCreateCloneApiTypes) {
  return api.post<MediaListType>(`media-lists/${id}/clone`, body)
}

export async function generateMediaListRecommendationsApi(mediaListId: string, body: MediaListGenerateRecommendationsApiTypes, options?: RequestOptions) {
  return api.post<RecommendationResponseType>(`media-lists/${mediaListId}/recommendations`, body, options)
}

export async function getMediaListRecommendationsLimitApi(mediaListId: string, options?: RequestOptions) {
  return api.get<MediaListRecommendationsLimitType>(`media-lists/${mediaListId}/recommendations/limit`, options)
}

export async function deleteMediaListsApi(mediaListId: string) {
  return api.delete<MediaListType>(`media-lists/${mediaListId}`)
}

export async function updateMediaListsApi(mediaListId: string, body: MediaListUpdateApiTypes) {
  return api.patch<MediaListType>(`media-lists/${mediaListId}`, {
    ...body,
    title: body.title || null,
  })
}

export async function createLikeMediaListApi(mediaListId: string) {
  return api.post<MediaListLikeType>(`media-lists/${mediaListId}/like`)
}

export async function deleteLikeMediaListApi(mediaListId: string) {
  return api.delete<MediaListLikeType>(`media-lists/${mediaListId}/like`)
}
