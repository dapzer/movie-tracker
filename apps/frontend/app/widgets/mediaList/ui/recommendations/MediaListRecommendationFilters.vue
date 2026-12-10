<script setup lang="ts">
import type {
  UiFiltersModel,
  UiMultiSelectFilterConfig,
} from "~/shared/ui/UiFilters"
import { useI18n } from "#imports"
import { MediaItemStatusNameEnum, MediaTypeEnum, TMDB_GENRE_IDS } from "@movie-tracker/types"
import { computed } from "vue"
import { UiFilters, UiFiltersDrawer } from "~/shared/ui/UiFilters"
import { refsToAccessorObject } from "~/shared/utils/refsToAccessorObject"

const statusesModel = defineModel<MediaItemStatusNameEnum[]>("statuses", { default: () => [] })
const mediaTypesModel = defineModel<MediaTypeEnum[]>("mediaTypes", { default: () => [] })
const genresModel = defineModel<string[]>("genres", { default: () => [] })

const { t } = useI18n()

interface RecommendationFilterConfigs {
  statuses: UiMultiSelectFilterConfig & { id: "statuses" }
  mediaTypes: UiMultiSelectFilterConfig & { id: "mediaTypes" }
  genres: UiMultiSelectFilterConfig & { id: "genres" }
}

type RecommendationFiltersConfig = Array<RecommendationFilterConfigs[keyof RecommendationFilterConfigs]>

const filterConfigs = computed(() => ({
  statuses: {
    type: "multiSelect",
    id: "statuses",
    title: t("mediaList.recommendations.filters.watchStatus"),
    drawerVariant: "checkbox",
    options: [
      MediaItemStatusNameEnum.VIEWED,
      MediaItemStatusNameEnum.WATCHING_NOW,
      MediaItemStatusNameEnum.NOT_VIEWED,
      MediaItemStatusNameEnum.WAIT_NEW_PART,
    ].map(value => ({
      label: t(`mediaItem.status.${value}`),
      value,
    })),
  },
  mediaTypes: {
    type: "multiSelect",
    id: "mediaTypes",
    title: t("mediaList.filters.mediaType"),
    drawerVariant: "checkbox",
    options: [
      {
        label: t("details.mediaType.movie"),
        value: MediaTypeEnum.MOVIE,
      },
      {
        label: t("details.mediaType.tv"),
        value: MediaTypeEnum.TV,
      },
    ],
  },
  genres: {
    type: "multiSelect",
    id: "genres",
    title: t("mediaList.filters.genres"),
    drawerVariant: "tag",
    options: TMDB_GENRE_IDS.map((value: string) => ({
      label: t(`details.genres.all.${value}`),
      value,
    })),
  },
}) satisfies RecommendationFilterConfigs)

const filtersConfig = computed<RecommendationFiltersConfig>(() => [
  filterConfigs.value.statuses,
  filterConfigs.value.mediaTypes,
  filterConfigs.value.genres,
])

const filtersModel = computed<UiFiltersModel<RecommendationFiltersConfig>>(() => {
  return refsToAccessorObject({
    statuses: statusesModel,
    mediaTypes: mediaTypesModel,
    genres: genresModel,
  })
})
</script>

<template>
  <div :class="$style.wrapper">
    <div :class="$style.desktopFilters">
      <UiFilters
        v-model="filtersModel"
        :config="filtersConfig"
      />
    </div>

    <div :class="$style.mobileFilters">
      <UiFiltersDrawer
        v-model="filtersModel"
        :config="filtersConfig"
        :title="$t('mediaList.filters.title')"
        :reset-label="$t('mediaList.filters.reset')"
      />
    </div>
  </div>
</template>

<style module lang="scss">
@use "~/shared/styles/mixins" as *;

.desktopFilters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}

.mobileFilters {
  display: none;
}

@include mobilePlusDevice {
  .desktopFilters {
    display: none;
  }

  .mobileFilters {
    display: block;
  }
}
</style>
