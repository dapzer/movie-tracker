<script setup lang="ts">
import type { MediaRatingCardProps } from "~/entities/mediaRating"
import { computed, useI18n } from "#imports"
import { MediaRatingCard } from "~/entities/mediaRating"
import { MovieHoverMenu } from "~/entities/movieHoverMenu"
import { getCurrentMediaDetails } from "~/shared/utils/getCurrentMediaDetails"

interface MovieCardWithHoverMenuProps extends MediaRatingCardProps {}

const props = defineProps<MovieCardWithHoverMenuProps>()
const { locale } = useI18n()

const details = computed(() => {
  return getCurrentMediaDetails(props.mediaRating.mediaDetails, locale.value)
})
</script>

<template>
  <MediaRatingCard
    :full-height="props.fullHeight"
    :media-rating="props.mediaRating"
    :user="props.user"
    :width="props.width"
    :priority="props.priority"
  >
    <template #control>
      <MovieHoverMenu
        :media-id="props.mediaRating.mediaId"
        :media-type="props.mediaRating.mediaType"
        :title="details?.title || details?.originalTitle"
      />
    </template>
  </MediaRatingCard>
</template>
