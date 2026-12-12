import type { RecommendationResponseType } from "@movie-tracker/types"
import type { UseQueryOptions } from "@tanstack/vue-query"
import type { Ref } from "vue"
import { useRequestHeaders } from "#app"
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query"
import { createRecommendationSessionApi, getRecommendationSessionApi } from "~/api/recommendations/recommendationsApi"
import { RecommendationsQueryKeys } from "~/api/recommendations/recommendationsApiQueryKeys"

export function useCreateRecommendationSessionApi() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: [RecommendationsQueryKeys.CREATE_SESSION],
    mutationFn: async (args?: { signal?: AbortSignal }) => {
      return createRecommendationSessionApi({ signal: args?.signal })
    },
    onSuccess: (data) => {
      queryClient.setQueryData<RecommendationResponseType>(
        [RecommendationsQueryKeys.GET_SESSION, data.sessionId],
        {
          sessionId: data.sessionId,
          recommendations: [],
        },
      )
    },
  })
}

export function useGetRecommendationSessionApi(
  sessionId: Ref<string | undefined>,
  options?: Omit<UseQueryOptions<RecommendationResponseType>, "queryKey" | "queryFn">,
) {
  return useQuery({
    queryKey: [RecommendationsQueryKeys.GET_SESSION, sessionId],
    queryFn: () => {
      const headers = useRequestHeaders(["cookie"])

      if (!headers.cookie?.includes("session") && import.meta.server) {
        throw new Error("No session cookie found")
      }

      return getRecommendationSessionApi(sessionId.value!, { headers })
    },
    staleTime: Infinity,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    ...options,
  })
}
