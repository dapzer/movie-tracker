<script setup lang="ts">
import type { RecommendationItemType } from "@movie-tracker/types"
import { UiButton } from "~/shared/ui/UiButton"
import { UiIcon } from "~/shared/ui/UiIcon"
import { UiTypography } from "~/shared/ui/UiTypography"
import MediaListRecommendationCard from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationCard.vue"

interface MediaListRecommendationsResultsProps {
  recommendations: RecommendationItemType[]
  canGenerate: boolean
  isPending: boolean
}

const props = defineProps<MediaListRecommendationsResultsProps>()
const emits = defineEmits<{
  (event: "generate"): void
}>()
</script>

<template>
  <section :class="$style.wrapper">
    <div :class="$style.header">
      <UiTypography variant="title4">
        {{ $t("mediaList.recommendations.results.title") }}
      </UiTypography>
      <UiTypography variant="description">
        {{ $t("mediaList.recommendations.results.description") }}
      </UiTypography>
    </div>

    <div :class="$style.grid">
      <MediaListRecommendationCard
        v-for="(recommendation, index) in props.recommendations"
        :key="recommendation.mediaDetails!.id"
        :recommendation="recommendation"
        :priority="index < 3"
      />
    </div>

    <UiButton
      v-if="!props.isPending"
      :class="$style.generateMoreButton"
      variant="text"
      scheme="link"
      :disabled="!props.canGenerate"
      with-icon
      @click="emits('generate')"
    >
      <UiIcon
        name="icon:sparkle"
        :size="18"
      />
      {{ $t("mediaList.recommendations.generateMore") }}
    </UiButton>
  </section>
</template>

<style module lang="scss">
@use "~/shared/styles/mixins" as *;

.wrapper {
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 20px;
  width: 100%;
}

.header {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
}

.grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
  width: 100%;
  padding-bottom: 20px;
}

.generateMoreButton {
  gap: 6px;
}

@include tabletDevice {
  .grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@include mobilePlusDevice {
  .wrapper {
    gap: 12px;
  }

  .grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    padding-bottom: 12px;
  }
}
</style>
