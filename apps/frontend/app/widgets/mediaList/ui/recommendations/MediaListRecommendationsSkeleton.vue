<script setup lang="ts">
import MediaListRecommendationCardSkeleton from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationCardSkeleton.vue"
</script>

<template>
  <div
    :class="$style.wrapper"
    aria-hidden="true"
  >
    <MediaListRecommendationCardSkeleton
      v-for="index in 6"
      :key="index"
    />
  </div>
</template>

<style module lang="scss">
@use "~/shared/styles/mixins" as *;

.wrapper {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
  width: 100%;
  padding-bottom: 20px;
}

@include tabletDevice {
  .wrapper {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@include mobilePlusDevice {
  .wrapper {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    padding-bottom: 12px;

    > :nth-child(3) {
      border-bottom: none;
    }

    > :nth-child(n + 4) {
      display: none;
    }
  }
}
</style>
