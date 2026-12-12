<script setup lang="ts">
import type { MediaTypeEnum } from "@movie-tracker/types"
import { computed, ref } from "vue"
import { useGetMediaRatingByMediaIdApi } from "~/api/mediaRatings/useMediaRatingsApi"
import { MediaRatingSelectModal } from "~/entities/mediaRating"
import { useAuth } from "~/shared/composables/useAuth"
import { UiAvatar } from "~/shared/ui/UiAvatar"
import { UiButton } from "~/shared/ui/UiButton"
import { UiIcon } from "~/shared/ui/UiIcon"
import { UiRating } from "~/shared/ui/UiRating"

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
  <button
    v-if="currentRating"
    type="button"
    :class="$style.ratingButton"
    :aria-label="$t('mediaRating.updateRate')"
    @click="isOpenModal = true"
  >
    <UiRating
      :class="$style.rating"
      :value="currentRating"
    >
      <template
        v-if="profile"
        #beforeContent
      >
        <div :class="$style.avatarOverlay">
          <UiAvatar
            :size="16"
            :src="profile.image"
            :placeholder-id="profile.id"
            :alt="profile.name"
          />
          <UiIcon
            :class="$style.pencilIcon"
            block
            name="icon:pencil"
            :size="12"
          />
        </div>
      </template>
    </UiRating>
  </button>

  <UiButton
    v-else
    :class="$style.action"
    :aria-label="$t('mediaRating.rate')"
    scheme="gold"
    @click="isOpenModal = true"
  >
    <UiIcon
      name="icon:rating-star"
      :size="16"
      block
    />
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
.ratingButton {
  display: flex;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;

  &:hover {
    .avatarOverlay {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      overflow: hidden;
      border-radius: 100%;

      .pencilIcon {
        position: absolute;
        top: 50%;
        left: 50%;
        z-index: 1;
        display: block;
        transform: translate(-50%, -50%);
      }

      &::after {
        content: "";
        position: absolute;
        top: 0;
        left: 0;
        z-index: 0;
        width: 100%;
        height: 100%;
        background-color: var(--c-black-30);
      }
    }
  }
}

.rating {
  gap: 6px;
}

.avatarOverlay {
  .pencilIcon {
    display: none;
  }
}

.action {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border-radius: var(--s-border-radius-small);
  background: var(--c-gold-25);
  color: var(--c-gold);

  &:hover {
    background: var(--c-gold-30);
  }
}
</style>
