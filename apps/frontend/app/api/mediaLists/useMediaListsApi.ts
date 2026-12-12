import type { MediaListType, RecommendationResponseType } from "@movie-tracker/types"
import type { UseQueryOptions } from "@tanstack/vue-query"
import type { MediaListCreateCloneApiTypes, MediaListGenerateRecommendationsApiTypes, MediaListUpdateApiTypes } from "~/api/mediaLists/mediaListsApiTypes"
import { useRequestHeaders } from "#app"
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query"
import { MediaItemsQueryKeys } from "~/api/mediaItems/mediaItemsApiQueryKeys"
import {
  createLikeMediaListApi,
  createMediaListsApi,
  createMediaListsCloneApi,
  deleteLikeMediaListApi,
  deleteMediaListsApi,
  generateMediaListRecommendationsApi,
  getMediaListRecommendationsLimitApi,
  getMediaListsApi,
  getMediaListsByIdApi,
  updateMediaListsApi,
} from "~/api/mediaLists/mediaListsApi"
import { MediaListsQueryKeys } from "~/api/mediaLists/mediaListsApiQueryKeys"
import { RecommendationsQueryKeys } from "~/api/recommendations/recommendationsApiQueryKeys"

export function useGetMediaListsApi(options?: Omit<UseQueryOptions, "queryKey" | "queryFn">) {
  return useQuery({
    queryKey: [MediaListsQueryKeys.GET_ALL],
    queryFn: () => {
      const headers = useRequestHeaders(["cookie"])

      if (!headers.cookie?.includes("session") && import.meta.server) {
        throw new Error("No session cookie found")
      }

      return getMediaListsApi(undefined, { headers })
    },
    retry: false,
    ...options,
  })
}

export function useGetMediaListsByUserIdApi(userId: string) {
  return useQuery({
    queryKey: [MediaListsQueryKeys.GET_BY_USER_ID, userId],
    queryFn: () => {
      const headers = useRequestHeaders(["cookie"])
      return getMediaListsApi({ userId }, { headers })
    },
    retry: false,
    retryOnMount: false,
  })
}

export function useGetMediaListByIdApi(mediaListId: string, options?: Omit<UseQueryOptions, "queryKey" | "queryFn">) {
  return useQuery({
    queryKey: [MediaListsQueryKeys.GET_BY_ID, mediaListId],
    queryFn: () => {
      const headers = useRequestHeaders(["cookie"])
      return getMediaListsByIdApi(mediaListId, { headers })
    },
    ...options,
  })
}

export function useCreateMediaListApi() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: [MediaListsQueryKeys.CREATE],
    mutationFn: async (body: MediaListUpdateApiTypes) => await createMediaListsApi(body),
    onSuccess: async (data) => {
      await queryClient.setQueryData([MediaListsQueryKeys.GET_ALL], (oldData: MediaListType[]) => [...oldData, data])
    },
  })
}

export function useCreateMediaListCloneApi() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: [MediaListsQueryKeys.CREATE],
    mutationFn: async (args: {
      mediaListId: string
      body: MediaListCreateCloneApiTypes
    }) => await createMediaListsCloneApi(args.mediaListId, args.body),
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.setQueryData([MediaListsQueryKeys.GET_ALL], (oldData: MediaListType[]) => [...oldData, data]),
        queryClient.refetchQueries({
          queryKey: [MediaItemsQueryKeys.GET_ALL],
        }),
      ])
    },
  })
}

export function useGetMediaListRecommendationsLimitApi(
  mediaListId: string,
  options?: Omit<UseQueryOptions, "queryKey" | "queryFn">,
) {
  return useQuery({
    queryKey: [MediaListsQueryKeys.RECOMMENDATIONS_LIMIT, mediaListId],
    queryFn: () => {
      const headers = useRequestHeaders(["cookie"])

      if (!headers.cookie?.includes("session") && import.meta.server) {
        throw new Error("No session cookie found")
      }

      return getMediaListRecommendationsLimitApi(mediaListId, { headers })
    },
    retry: false,
    refetchInterval: 60_000,
    ...options,
  })
}

export function useGenerateMediaListRecommendationsApi() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: [MediaListsQueryKeys.GENERATE_RECOMMENDATIONS],
    mutationFn: async (args: {
      mediaListId: string
      body: MediaListGenerateRecommendationsApiTypes
      signal?: AbortSignal
    }) => await generateMediaListRecommendationsApi(args.mediaListId, args.body, { signal: args.signal }),
    onSuccess: (data) => {
      queryClient.setQueryData<RecommendationResponseType>(
        [RecommendationsQueryKeys.GET_SESSION, data.sessionId],
        oldData => ({
          sessionId: data.sessionId,
          recommendations: [
            ...(oldData?.recommendations ?? []),
            ...data.recommendations,
          ],
        }),
      )
    },
    onSettled: async (_data, error, variables) => {
      if (error instanceof Error && error.name === "AbortError") {
        return
      }

      await queryClient.refetchQueries({
        queryKey: [MediaListsQueryKeys.RECOMMENDATIONS_LIMIT, variables.mediaListId],
      })
    },
  })
}

export function useDeleteMediaListApi() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: [MediaListsQueryKeys.DELETE],
    mutationFn: async (id: string) => await deleteMediaListsApi(id),
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.resetQueries({
          queryKey: [MediaListsQueryKeys.GET_BY_ID, data.id],
        }),
        queryClient.resetQueries({
          queryKey: [MediaItemsQueryKeys.GET_BY_MEDIA_LIST_ID, data.id],
          exact: false,
        }),
      ])
    },
  })
}

export function useUpdateMediaListApi() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: [MediaListsQueryKeys.UPDATE],
    mutationFn: async (args: {
      mediaListId: string
      body: MediaListUpdateApiTypes
    }) => await updateMediaListsApi(args.mediaListId, args.body),
    onSuccess: async (data) => {
      await queryClient.setQueryData([MediaListsQueryKeys.GET_BY_ID, data.humanFriendlyId], data)
    },
  })
}

export function useCreateLikeMediaListApi() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: [MediaListsQueryKeys.CREATE_LIKE],
    mutationFn: async (mediaListId: string) => await createLikeMediaListApi(mediaListId),
    onSuccess: async (data) => {
      await queryClient.setQueryData([MediaListsQueryKeys.GET_BY_ID, data.mediaListHumanFriendlyId], (oldData: MediaListType) => ({
        ...oldData,
        likesCount: (oldData.likesCount || 0) + 1,
        isLiked: true,
      }))
    },
  })
}

export function useDeleteLikeMediaListApi() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: [MediaListsQueryKeys.CREATE_LIKE],
    mutationFn: async (mediaListId: string) => await deleteLikeMediaListApi(mediaListId),
    onSuccess: async (data) => {
      await queryClient.setQueryData([MediaListsQueryKeys.GET_BY_ID, data.mediaListHumanFriendlyId], (oldData: MediaListType) => ({
        ...oldData,
        likesCount: (oldData.likesCount || 0) - 1,
        isLiked: false,
      }))
    },
  })
}
