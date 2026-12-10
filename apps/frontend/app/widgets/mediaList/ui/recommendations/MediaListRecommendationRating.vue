<script setup lang="ts">
import type { MediaTypeEnum } from "@movie-tracker/types"
import { computed, ref } from "vue"
import { useGetMediaRatingByMediaIdApi } from "~/api/mediaRatings/useMediaRatingsApi"
import { MediaRatingSelectModal } from "~/entities/mediaRating"
import { useAuth } from "~/shared/composables/useAuth"
import { UiAvatar } from "~/shared/ui/UiAvatar"
import { UiButton } from "~/shared/ui/UiButton"
import { UiIcon } from "~/shared/ui/UiIcon"
import { UiTypography } from "~/shared/ui/UiTypography"

interface MediaListRecommendationRatingProps {
  mediaId: number
  mediaType: MediaTypeEnum
  title: string
}

const props = defineProps<MediaListRecommendationRatingProps>()
const isOpenModal = ref(false)
const { profile } = useAuth()
const getMediaRatingApi = useGetMediaRatingByMediaIdApi({ mediaId: props.mediaId })
const currentRating = computed(() => getMediaRatingApi.data.value?.rating)
</script>

<template>
  <UiButton
    :class="[$style.action, { [$style.rated]: currentRating }]"
    :aria-label="currentRating ? $t('mediaRating.updateRate') : $t('mediaRating.rate')"
    variant="boxed"
    scheme="gold"
    @click="isOpenModal = true"
  >
    <UiAvatar
      v-if="currentRating && profile"
      :src="profile.image"
      :placeholder-id="profile.id"
      :alt="profile.name"
      :size="20"
    />
    <UiIcon
      v-if="currentRating"
      :class="$style.ratingStar"
      name="icon:rating-star-filled"
      :size="16"
    />
    <UiIcon
      v-else
      name="icon:rating-star"
      :size="18"
    />
    <UiTypography
      v-if="currentRating"
      :class="$style.ratingValue"
      as="span"
      variant="labelSmall"
    >
      {{ currentRating }}
    </UiTypography>
  </UiButton>

  <MediaRatingSelectModal
    v-if="isOpenModal"
    v-model="isOpenModal"
    :media-id="props.mediaId"
    :media-type="props.mediaType"
    :current-rating="getMediaRatingApi.data.value"
    :title="props.title"
  />
</template>

<style module lang="scss">
@use "~/shared/styles/mixins" as *;

.action {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: 32px;
  height: 32px;
  padding: 2px;

  &.rated {
    width: auto;
    gap: 5px;
    padding: 2px 8px 2px 6px;
  }
}

.ratingValue {
  color: var(--c-gold);
  font-weight: var(--fw-semi-bold);
}

@include mobilePlusDevice {
  .ratingStar {
    display: none;
  }
}
</style>
