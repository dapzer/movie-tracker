<script setup lang="ts">
import type { MediaListRecommendationsLimitType } from "@movie-tracker/types"
import { UiTypography } from "~/shared/ui/UiTypography"
import MediaListRecommendationsLimitCard from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationsLimitCard.vue"

interface MediaListRecommendationsHeaderProps {
  listTitle: string
  limit?: MediaListRecommendationsLimitType
}

const props = defineProps<MediaListRecommendationsHeaderProps>()
</script>

<template>
  <div :class="$style.wrapper">
    <div :class="$style.titleWrapper">
      <UiTypography
        as="h1"
        variant="title2"
      >
        {{ $t("mediaList.recommendations.title") }}
      </UiTypography>
      <UiTypography :class="$style.subtitle">
        {{ $t("mediaList.recommendations.subtitle", { title: props.listTitle }) }}
      </UiTypography>
    </div>

    <MediaListRecommendationsLimitCard
      v-if="props.limit"
      :class="$style.limitCard"
      :limit="props.limit"
    />
  </div>
</template>

<style module lang="scss">
@use "~/shared/styles/mixins" as *;

.wrapper {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
}

.titleWrapper {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 20px;
}

.subtitle {
  color: var(--c-description);
}

@include mobilePlusDevice {
  .wrapper {
    align-items: stretch;
    flex-direction: column;
    gap: 16px;
  }

  .limitCard {
    align-self: stretch;
  }
}
</style>
Ф
