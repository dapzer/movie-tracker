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
      <UiButton
        v-if="!props.hideTrackingMenu"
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
        <span>{{ $t("mediaItem.management") }}</span>
      </UiButton>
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
  z-index: 2;

  button {
    --action-display: none;
  }
}

.managementButton {
  position: absolute;
  left: 6px;
  right: 6px;
  bottom: 6px;
  z-index: 2;
  width: auto;
  height: 36px;
  font-size: var(--fs-label-small);
  line-height: var(--lh-label-small);

  span {
    @include ellipsisText();
  }
}
</style>
