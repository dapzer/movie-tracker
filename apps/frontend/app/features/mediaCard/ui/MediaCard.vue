<script lang="ts" setup>
import type { MediaItemType } from "@movie-tracker/types"
import { useLocalePath } from "#i18n"
import { computed, useI18n } from "#imports"
import { ref } from "vue"
import { MovieHoverMenu } from "~/entities/movieHoverMenu"
import MediaCardManagementMenuDrawer from "~/features/mediaCard/ui/managementMenu/MediaCardManagementMenuDrawer.vue"
import MediaCardRating from "~/features/mediaCard/ui/MediaCardRating.vue"
import { UiButton } from "~/shared/ui/UiButton"
import { UiMediaCard } from "~/shared/ui/UiCard"
import { UiIcon } from "~/shared/ui/UiIcon"
import { getCurrentMediaDetails } from "~/shared/utils/getCurrentMediaDetails"
import { getProxiedImageUrl } from "~/shared/utils/getProxiedImageUrl"

interface MediaCardProps {
  mediaItem: MediaItemType
  width?: number
  fullHeight?: boolean
  hideTrackingMenu?: boolean
  canEditRating?: boolean
  priority?: boolean
}

const props = defineProps<MediaCardProps>()

const localePath = useLocalePath()
const { locale } = useI18n()
const isTrackingMenuOpen = ref(false)

const details = computed(() => {
  return getCurrentMediaDetails(props.mediaItem.mediaDetails, locale.value)
})

const createdDate = computed(() => {
  return props.mediaItem.createdAt
})
</script>

<template>
  <UiMediaCard
    :class="$style.wrapper"
    :title="(details?.title || details?.originalTitle)!"
    :image-src="getProxiedImageUrl(details?.poster, 360)"
    :link-url="localePath(`/details/${props.mediaItem.mediaType}/${props.mediaItem.mediaId}`)"
    :width="props.width"
    :full-height="props.fullHeight"
    :priority="props.priority"
    fallback-image-src="/defaultMoviePoster.svg"
  >
    <template
      #imageOverlay
    >
      <div
        v-if="!props.hideTrackingMenu"
        :class="$style.managementButtonSafeArea"
        @click.stop
      >
        <UiButton
          type="button"
          scheme="glass"
          size="medium"
          with-icon
          :class="$style.managementButton"
          @click="isTrackingMenuOpen = true"
        >
          <UiIcon
            name="icon:management"
            :size="18"
            block
          />
          <span :class="$style.managementLabel">{{ $t("mediaItem.management") }}</span>
        </UiButton>
      </div>
      <MediaCardManagementMenuDrawer
        v-if="!props.hideTrackingMenu"
        v-model="isTrackingMenuOpen"
        :media-item="props.mediaItem"
      />
      <MovieHoverMenu
        :class="$style.hoverMenu"
        :media-id="props.mediaItem.mediaId"
        :media-type="props.mediaItem.mediaType"
        :title="details?.title || details?.originalTitle"
      />
    </template>

    <template #description>
      <NuxtTime
        v-if="createdDate"
        :datetime="createdDate"
        :locale="locale"
        month="short"
        day="numeric"
        year="numeric"
      />
    </template>
    <template
      v-if="props.canEditRating || props.mediaItem.mediaRating"
      #content
    >
      <MediaCardRating
        :class="$style.rating"
        :media-item="props.mediaItem"
        :can-edit-rating="props.canEditRating"
      />
    </template>
  </UiMediaCard>
</template>

<style lang="scss" module>
@use "~/shared/styles/mixins" as *;

.wrapper {
  position: relative;

  @include hoverAvailable {
    &:hover {
      .rating button {
        --action-display: flex !important;
      }

      .managementButton {
        gap: 4px;
        padding: 0 10px;
      }

      .managementLabel {
        max-width: 120px;
        opacity: 1;
      }
    }
  }

  .hoverMenu {
    top: 0;
    right: 8px;
  }
}

.rating {
  position: absolute;
  top: 14px;
  left: 14px;

  button {
    --action-display: none;
  }
}

.managementButtonSafeArea {
  position: absolute;
  right: 0;
  bottom: 0;
  z-index: 2;
  padding: 6px;
  max-width: 100%;
}

.managementButton {
  min-width: 36px;
  max-width: 100%;
  height: 36px;
  padding: 0;
  gap: 0;
  font-size: var(--fs-label-small);
  transition: 0.18s ease;
  border-radius: var(--s-border-radius-huge);
}

.managementLabel {
  @include ellipsisText();
  max-width: 0;
  opacity: 0;
  transition: 0.18s ease;
}
</style>
