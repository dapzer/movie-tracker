<script setup lang="ts">
import type { MediaItemStatusNameEnum, MediaListType, MediaTypeEnum } from "@movie-tracker/types"
import { useI18n } from "#imports"
import { FetchError, HttpStatus } from "@movie-tracker/utils"
import { useRouteQuery } from "@vueuse/router"
import { computed, onUnmounted, ref, watch } from "vue"
import { toast } from "vue3-toastify"
import {
  useGenerateMediaListRecommendationsApi,
  useGetMediaListRecommendationsLimitApi,
} from "~/api/mediaLists/useMediaListsApi"
import {
  useCreateRecommendationSessionApi,
  useGetRecommendationSessionApi,
} from "~/api/recommendations/useRecommendationsApi"
import MediaListRecommendationsEmptyState
  from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsEmptyState.vue"
import MediaListRecommendationsGenerating
  from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsGenerating.vue"
import MediaListRecommendationsHeader from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsHeader.vue"
import MediaListRecommendationsResults from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsResults.vue"
import MediaListRecommendationsSkeleton
  from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsSkeleton.vue"
import MediaListRecommendationsSourcePanel
  from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsSourcePanel.vue"

interface MediaListRecommendationsProps {
  mediaList: MediaListType
}

const props = defineProps<MediaListRecommendationsProps>()
const RECOMMENDATIONS_BATCH_SIZE = 10
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const { t } = useI18n()

let generationController: AbortController | undefined

const statuses = ref<MediaItemStatusNameEnum[]>([])
const mediaTypes = ref<MediaTypeEnum[]>([])
const genres = ref<string[]>([])

const sessionIdQuery = useRouteQuery<string | undefined, string | undefined>("sessionId", undefined, {
  mode: "replace",
  transform: (value) => {
    const normalized = typeof value === "string" ? value.trim() : ""
    return UUID_REGEX.test(normalized) ? normalized : undefined
  },
})

const createSessionApi = useCreateRecommendationSessionApi()
const generateRecommendationsApi = useGenerateMediaListRecommendationsApi()
const recommendationSessionApi = useGetRecommendationSessionApi(sessionIdQuery, {
  enabled: computed(() => Boolean(sessionIdQuery.value)),
})
const recommendationsLimitApi = useGetMediaListRecommendationsLimitApi(props.mediaList.id)

await Promise.all([
  recommendationsLimitApi.suspense(),
  sessionIdQuery.value ? recommendationSessionApi.suspense().catch(() => undefined) : Promise.resolve(),
])

if (import.meta.client) {
  watch(
    () => recommendationSessionApi.error.value,
    (error) => {
      if (error instanceof FetchError && error.statusCode === HttpStatus.NOT_FOUND) {
        sessionIdQuery.value = undefined
      }
    },
    { immediate: true },
  )
}

const recommendationsLimit = computed(() => recommendationsLimitApi.data.value)
const recommendations = computed(() => {
  if (createSessionApi.isPending.value) {
    return []
  }

  return recommendationSessionApi.data.value?.recommendations ?? []
})
const isPending = computed(() => {
  return createSessionApi.isPending.value || generateRecommendationsApi.isPending.value
})
const isSessionLoading = computed(() => Boolean(sessionIdQuery.value) && recommendationSessionApi.isLoading.value)
const isListEmpty = computed(() => props.mediaList.mediaItemsCount === 0)
const isLimitReached = computed(() => recommendationsLimit.value?.remaining === 0)

const filters = computed(() => ({
  statuses: statuses.value.length ? statuses.value : undefined,
  mediaTypes: mediaTypes.value.length ? mediaTypes.value : undefined,
  genres: genres.value.length ? genres.value.map(Number) : undefined,
}))

const canGenerate = computed(() => {
  return !isPending.value && !isSessionLoading.value && !isLimitReached.value && !isListEmpty.value
})

const listTitle = computed(() => props.mediaList.title || t("mediaList.favorites"))

function getGenerationErrorMessage(error: unknown) {
  if (error instanceof FetchError) {
    if (error.statusCode === HttpStatus.TOO_MANY_REQUESTS) {
      return t("mediaList.recommendations.errors.rateLimit")
    }
    if (error.statusCode === HttpStatus.BAD_REQUEST) {
      return t("mediaList.recommendations.errors.noMatchingItems")
    }
    if (error.statusCode === HttpStatus.CONFLICT) {
      return t("mediaList.recommendations.errors.sessionBusy")
    }
  }

  return t("mediaList.recommendations.errors.generation")
}

async function generateRecommendations(options: { regenerate?: boolean } = {}) {
  if (!canGenerate.value) {
    return
  }

  const shouldCreateSession = options.regenerate || !sessionIdQuery.value
  const controller = new AbortController()
  generationController = controller

  try {
    let targetSessionId = sessionIdQuery.value

    if (shouldCreateSession) {
      const { sessionId } = await createSessionApi.mutateAsync({
        signal: controller.signal,
      })
      sessionIdQuery.value = sessionId
      targetSessionId = sessionId
    }

    await generateRecommendationsApi.mutateAsync({
      mediaListId: props.mediaList.id,
      signal: controller.signal,
      body: {
        count: RECOMMENDATIONS_BATCH_SIZE,
        sessionId: targetSessionId,
        ...filters.value,
      },
    })
  }
  catch (error) {
    if (error instanceof FetchError && error.statusCode === HttpStatus.NOT_FOUND) {
      sessionIdQuery.value = undefined
    }

    if (!(error instanceof Error && error.name === "AbortError")) {
      toast.error(getGenerationErrorMessage(error))
    }
  }
  finally {
    if (generationController === controller) {
      generationController = undefined
    }
  }
}

function cancelGeneration() {
  generationController?.abort()
}

onUnmounted(cancelGeneration)
</script>

<template>
  <div :class="$style.wrapper">
    <MediaListRecommendationsHeader
      :list-title="listTitle"
      :limit="recommendationsLimit"
    />

    <MediaListRecommendationsSourcePanel
      v-if="!isPending && !isListEmpty"
      v-model:statuses="statuses"
      v-model:media-types="mediaTypes"
      v-model:genres="genres"
      :can-generate="canGenerate"
      :has-recommendations="recommendations.length > 0"
      @regenerate="generateRecommendations({ regenerate: true })"
    />

    <MediaListRecommendationsGenerating
      v-if="isPending && !recommendations.length"
      @cancel="cancelGeneration"
    />

    <MediaListRecommendationsEmptyState
      v-if="!isPending && !isSessionLoading && !recommendations.length"
      :disabled="!canGenerate"
      :is-list-empty="isListEmpty"
      :is-limit-reached="isLimitReached"
      @generate="generateRecommendations()"
    />

    <MediaListRecommendationsResults
      v-if="recommendations.length"
      :recommendations="recommendations"
      :can-generate="canGenerate"
      :is-pending="isPending"
      @generate="generateRecommendations()"
    />

    <MediaListRecommendationsSkeleton v-if="(isPending || isSessionLoading) && !recommendations.length" />

    <MediaListRecommendationsGenerating
      v-if="isPending && recommendations.length"
      @cancel="cancelGeneration"
    />
  </div>
</template>

<style module lang="scss">
.wrapper {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
</style>
