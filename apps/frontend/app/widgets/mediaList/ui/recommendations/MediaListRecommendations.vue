<script setup lang="ts">
import type { MediaItemStatusNameEnum, MediaListType, MediaTypeEnum, RecommendationItemType } from "@movie-tracker/types"
import { useI18n, useState } from "#imports"
import { FetchError, HttpStatus } from "@movie-tracker/utils"
import { computed, onUnmounted } from "vue"
import { toast } from "vue3-toastify"
import { useGenerateMediaListRecommendationsApi, useGetMediaListRecommendationsLimitApi } from "~/api/mediaLists/useMediaListsApi"
import MediaListRecommendationsEmptyState from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsEmptyState.vue"
import MediaListRecommendationsGenerating from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsGenerating.vue"
import MediaListRecommendationsHeader from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsHeader.vue"
import MediaListRecommendationsResults from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsResults.vue"
import MediaListRecommendationsSkeleton from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsSkeleton.vue"
import MediaListRecommendationsSourcePanel from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsSourcePanel.vue"

interface MediaListRecommendationsProps {
  mediaList: MediaListType
}

interface MediaListRecommendationsState {
  recommendations: RecommendationItemType[]
  sessionId?: string
  lastGenerationFiltersKey: string
  statuses: MediaItemStatusNameEnum[]
  mediaTypes: MediaTypeEnum[]
  genres: string[]
}

const props = defineProps<MediaListRecommendationsProps>()
const RECOMMENDATIONS_BATCH_SIZE = 10

const { t } = useI18n()

let generationController: AbortController | undefined

const state = useState<MediaListRecommendationsState>(
  `media-list-recommendations-state-${props.mediaList.id}`,
  () => ({
    recommendations: [],
    sessionId: undefined,
    lastGenerationFiltersKey: "",
    statuses: [],
    mediaTypes: [],
    genres: [],
  }),
)

const statuses = computed({
  get: () => state.value.statuses,
  set: (value) => {
    state.value.statuses = value
  },
})

const mediaTypes = computed({
  get: () => state.value.mediaTypes,
  set: (value) => {
    state.value.mediaTypes = value
  },
})

const genres = computed({
  get: () => state.value.genres,
  set: (value) => {
    state.value.genres = value
  },
})

const generateRecommendationsApi = useGenerateMediaListRecommendationsApi()
const recommendationsLimitApi = useGetMediaListRecommendationsLimitApi(props.mediaList.id)
await recommendationsLimitApi.suspense()

const recommendationsLimit = computed(() => recommendationsLimitApi.data.value)
const isPending = computed(() => generateRecommendationsApi.isPending.value)
const isListEmpty = computed(() => props.mediaList.mediaItemsCount === 0)
const isLimitReached = computed(() => recommendationsLimit.value?.remaining === 0)

const filters = computed(() => ({
  statuses: statuses.value.length ? statuses.value : undefined,
  mediaTypes: mediaTypes.value.length ? mediaTypes.value : undefined,
  genres: genres.value.length ? genres.value.map(Number) : undefined,
}))

const filtersKey = computed(() => JSON.stringify({
  statuses: [...statuses.value].sort(),
  mediaTypes: [...mediaTypes.value].sort(),
  genres: [...genres.value].map(Number).sort((a, b) => a - b),
}))

const canGenerate = computed(() => {
  return !isPending.value && !isLimitReached.value && !isListEmpty.value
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
  }

  return t("mediaList.recommendations.errors.generation")
}

async function generateRecommendations(options: { regenerate?: boolean } = {}) {
  if (!canGenerate.value) {
    return
  }

  const startsNewSession = options.regenerate
    || !state.value.sessionId
    || state.value.lastGenerationFiltersKey !== filtersKey.value
  const controller = new AbortController()
  generationController = controller

  try {
    const response = await generateRecommendationsApi.mutateAsync({
      mediaListId: props.mediaList.id,
      signal: controller.signal,
      body: {
        count: RECOMMENDATIONS_BATCH_SIZE,
        sessionId: startsNewSession ? undefined : state.value.sessionId,
        ...filters.value,
      },
    })

    state.value.recommendations = startsNewSession
      ? response.recommendations
      : [...state.value.recommendations, ...response.recommendations]
    state.value.sessionId = response.sessionId
    state.value.lastGenerationFiltersKey = filtersKey.value
  }
  catch (error) {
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
      :has-recommendations="state.recommendations.length > 0"
      @regenerate="generateRecommendations({ regenerate: true })"
    />

    <MediaListRecommendationsGenerating
      v-if="isPending && !state.recommendations.length"
      @cancel="cancelGeneration"
    />

    <MediaListRecommendationsEmptyState
      v-if="!isPending && !state.recommendations.length"
      :disabled="!canGenerate"
      :is-list-empty="isListEmpty"
      :is-limit-reached="isLimitReached"
      @generate="generateRecommendations()"
    />

    <MediaListRecommendationsResults
      v-if="state.recommendations.length"
      :recommendations="state.recommendations"
      :can-generate="canGenerate"
      :is-pending="isPending"
      @generate="generateRecommendations()"
    />

    <MediaListRecommendationsSkeleton v-if="isPending && !state.recommendations.length" />

    <MediaListRecommendationsGenerating
      v-if="isPending && state.recommendations.length"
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
