<script setup lang="ts">
import type { RecommendationItemType } from "@movie-tracker/types"
import { NuxtLink } from "#components"
import { useLocalePath } from "#i18n"
import { useI18n } from "#imports"
import { minsToTimeConverter } from "@movie-tracker/utils"
import { computed, ref } from "vue"
import { MediaListSelectorModal } from "~/entities/mediaList"
import { UiButton } from "~/shared/ui/UiButton"
import { UiDelimiter } from "~/shared/ui/UiDelimiter"
import { UiIcon } from "~/shared/ui/UiIcon"
import { UiImage } from "~/shared/ui/UiImage"
import { UiRating } from "~/shared/ui/UiRating"
import { UiTag } from "~/shared/ui/UiTag"
import { UiTypography } from "~/shared/ui/UiTypography"
import { getCurrentMediaDetails } from "~/shared/utils/getCurrentMediaDetails"
import { getProxiedImageUrl } from "~/shared/utils/getProxiedImageUrl"
import MediaListRecommendationRating from "~/widgets/mediaList/ui/recommendations/MediaListRecommendationRating.vue"

interface MediaListRecommendationCardProps {
  recommendation: RecommendationItemType
  priority?: boolean
}

const props = defineProps<MediaListRecommendationCardProps>()
const localePath = useLocalePath()
const { locale, t } = useI18n()
const isAddToListModalOpen = ref(false)
const hasOpenedAddToListModal = ref(false)

function openAddToListModal() {
  hasOpenedAddToListModal.value = true
  isAddToListModalOpen.value = true
}

const mediaDetails = computed(() => props.recommendation.mediaDetails)
const details = computed(() => getCurrentMediaDetails(mediaDetails.value, locale.value))
const title = computed(() => details.value?.title || details.value?.originalTitle || props.recommendation.title)
const description = computed(() => details.value?.overview)
const mediaId = computed(() => mediaDetails.value?.mediaId)
const linkUrl = computed(() => {
  return mediaId.value ? localePath(`/details/${props.recommendation.mediaType}/${mediaId.value}`) : ""
})
const score = computed(() => mediaDetails.value?.score ?? 0)
const genres = computed(() => mediaDetails.value?.genres.slice(0, 2) ?? [])
const runtime = computed(() => {
  const duration = mediaDetails.value?.duration
  if (!duration) {
    return ""
  }

  const time = minsToTimeConverter(duration)
  return [
    time.days ? `${time.days} ${t("ui.time.shortDay")}` : "",
    time.hours ? `${time.hours} ${t("ui.time.shortHour")}` : "",
    time.minutes ? `${time.minutes} ${t("ui.time.shortMin")}` : "",
  ].filter(Boolean).join(" ")
})
</script>

<template>
  <article :class="$style.wrapper">
    <div :class="$style.posterWrapper">
      <component
        :is="linkUrl ? NuxtLink : 'div'"
        :class="$style.imageLink"
        :to="linkUrl || undefined"
      >
        <UiImage
          :class="$style.poster"
          :src="getProxiedImageUrl(details?.poster, 360)"
          :width="146"
          :height="226"
          :loading="props.priority ? 'eager' : 'lazy'"
          :fetchpriority="props.priority ? 'high' : undefined"
          :alt="`${title} poster`"
          fallback-src="/defaultMoviePoster.svg"
        />
      </component>

      <div
        v-if="score || mediaId"
        :class="$style.ratings"
      >
        <UiRating
          v-if="score"
          :value="score"
        />
        <MediaListRecommendationRating
          v-if="mediaId"
          :media-id="mediaId"
          :media-type="props.recommendation.mediaType"
          :media-rating="props.recommendation.mediaRating"
          :title="title"
        />
      </div>
    </div>

    <div :class="$style.content">
      <div :class="$style.details">
        <div :class="$style.titleWrapper">
          <UiTypography
            :class="$style.title"
            :as="linkUrl ? NuxtLink : 'h2'"
            :to="linkUrl || undefined"
            variant="subheading"
            ellipsis
          >
            {{ title }}
          </UiTypography>
          <div
            v-if="runtime || props.recommendation.releaseYear"
            :class="$style.meta"
          >
            <div
              v-if="runtime"
              :class="$style.runtime"
            >
              <UiIcon
                name="icon:clocks"
                :size="16"
              />
              <UiTypography
                :class="$style.runtimeText"
                as="span"
                variant="labelSmall"
              >
                {{ runtime }}
              </UiTypography>
            </div>
            <UiDelimiter v-if="runtime && props.recommendation.releaseYear" />
            <UiTypography
              v-if="props.recommendation.releaseYear"
              :class="$style.year"
              as="span"
              variant="badge"
            >
              {{ props.recommendation.releaseYear }}
            </UiTypography>
          </div>
        </div>
        <div
          v-if="genres.length"
          :class="$style.genres"
        >
          <UiTag
            v-for="genre in genres"
            :key="genre"
          >
            {{ t(`details.genres.all.${genre}`) }}
          </UiTag>
        </div>
      </div>

      <UiTypography
        v-if="description"
        :class="$style.description"
        variant="description"
      >
        {{ description }}
      </UiTypography>

      <div
        v-if="mediaId"
        :class="$style.actions"
      >
        <UiButton
          :class="$style.addButton"
          variant="outlined"
          scheme="secondary"
          with-icon
          @click="openAddToListModal"
        >
          <UiIcon
            :class="$style.addButtonIcon"
            name="icon:list"
            :size="16"
            block
          />
          <span :class="$style.addButtonText">
            {{ $t("mediaList.addToList") }}
          </span>
        </UiButton>
      </div>
    </div>

    <MediaListSelectorModal
      v-if="mediaId && hasOpenedAddToListModal"
      v-model="isAddToListModalOpen"
      hide-trigger
      :media-id="mediaId"
      :media-type="props.recommendation.mediaType"
      :title="title"
    />
  </article>
</template>

<style module lang="scss">
@use "~/shared/styles/mixins" as *;

.wrapper {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  min-height: 250px;
  padding: 12px;
  border-radius: var(--s-border-radius);
  background: var(--c-card-background);
}

.posterWrapper {
  position: relative;
  flex-shrink: 0;
  width: 146px;
  height: 226px;
  overflow: hidden;
  border-radius: var(--s-border-radius-small);
}

.imageLink {
  display: block;
  width: 100%;
  height: 100%;
}

.poster {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ratings {
  position: absolute;
  top: 6px;
  left: 6px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.content {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  min-height: 226px;
  padding: 4px 0;
}

.details {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
}

.titleWrapper {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.title {
  width: fit-content;
  max-width: 100%;
}

.meta,
.runtime {
  display: flex;
  align-items: center;
}

.meta {
  gap: 8px;
}

.runtime {
  gap: 4px;
}

.runtimeText {
  color: var(--c-white-75);
}

.year {
  color: var(--c-white-60);
}

.genres {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}

.description {
  @include multiLineEllipsis(4);
  flex: 1;
  padding-right: 4px;
  color: var(--c-white-60);
}

.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  width: 100%;
  min-width: 0;
  margin-top: auto;
}

.addButton {
  max-width: 100%;
  min-width: 0;
  height: 32px;
  padding: 6px 14px;
  font-size: var(--fs-label-small);
}

.addButtonIcon {
  flex-shrink: 0;
}

.addButtonText {
  @include ellipsisText();
  min-width: 0;
}

@include mobilePlusDevice {
  .wrapper {
    gap: 12px;
    min-height: 214px;
    padding: 12px 0;
    border-radius: 0;
    background: transparent;

    &:not(:last-child) {
      border-bottom: 1px solid var(--c-stroke);
    }
  }

  .posterWrapper {
    width: 123px;
    height: 190px;
  }

  .content {
    gap: 12px;
    min-height: 190px;
    padding: 4px 0;
  }

  .details {
    gap: 8px;
  }

  .description {
    @include multiLineEllipsis(3);
  }
}
</style>
