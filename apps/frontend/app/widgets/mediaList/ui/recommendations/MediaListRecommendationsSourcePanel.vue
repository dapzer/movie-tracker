<script setup lang="ts">
import type { MediaItemStatusNameEnum, MediaTypeEnum } from "@movie-tracker/types"
import { UiButton } from "~/shared/ui/UiButton"
import { UiIcon } from "~/shared/ui/UiIcon"
import { UiTypography } from "~/shared/ui/UiTypography"
import MediaListRecommendationFilters from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationFilters.vue"

interface MediaListRecommendationsSourcePanelProps {
  canGenerate: boolean
  hasRecommendations: boolean
}

const props = defineProps<MediaListRecommendationsSourcePanelProps>()
const emits = defineEmits<{
  (event: "regenerate"): void
}>()
const statuses = defineModel<MediaItemStatusNameEnum[]>("statuses", { required: true })
const mediaTypes = defineModel<MediaTypeEnum[]>("mediaTypes", { required: true })
const genres = defineModel<string[]>("genres", { required: true })
</script>

<template>
  <section :class="$style.wrapper">
    <div :class="$style.content">
      <UiTypography variant="subheading">
        {{ $t("mediaList.recommendations.source.title") }}
      </UiTypography>
      <UiTypography variant="description">
        {{ $t("mediaList.recommendations.source.description") }}
      </UiTypography>
    </div>

    <div :class="$style.controls">
      <MediaListRecommendationFilters
        v-model:statuses="statuses"
        v-model:media-types="mediaTypes"
        v-model:genres="genres"
      />
      <UiButton
        :class="$style.generateButton"
        :disabled="!props.canGenerate"
        with-icon
        @click="emits('regenerate')"
      >
        <UiIcon
          name="icon:sparkle"
          :size="18"
        />
        {{ $t(props.hasRecommendations
          ? "mediaList.recommendations.regenerate"
          : "mediaList.recommendations.generate") }}
      </UiButton>
    </div>
  </section>
</template>

<style module lang="scss">
@use "~/shared/styles/mixins" as *;

.wrapper {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  width: 100%;
  padding: 20px;
  border: 1px solid var(--c-white-10);
  border-radius: var(--s-border-radius-super-huge);
}

.content {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.controls {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 32px;
}

.generateButton {
  gap: 8px;
  white-space: nowrap;
}

@include tabletDevice {
  .wrapper {
    align-items: flex-start;
    flex-direction: column;
  }

  .controls {
    justify-content: space-between;
    width: 100%;
  }
}

@include mobilePlusDevice {
  .wrapper {
    gap: 16px;
    padding: 16px;
  }

  .controls {
    align-items: stretch;
    flex-direction: column;
    gap: 16px;
  }

  .generateButton {
    justify-content: center;
    width: 100%;
  }
}
</style>
