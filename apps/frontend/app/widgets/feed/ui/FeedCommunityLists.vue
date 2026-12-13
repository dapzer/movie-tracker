<script setup lang="ts">
import type { MediaListType } from "@movie-tracker/types"
import { useLocalePath } from "#i18n"
import { MediaListCard, MediaListCardSkeleton } from "~/entities/mediaList"
import { UiSectionWithSeeMore } from "~/shared/ui/UiSectionWithSeeMore"
import FeedSlider from "~/widgets/feed/ui/FeedSlider.vue"

interface FeedCommunityListsProps {
  mediaLists?: MediaListType[]
  isLoading: boolean
}

const props = defineProps<FeedCommunityListsProps>()

const localePath = useLocalePath()
</script>

<template>
  <UiSectionWithSeeMore
    title-as="h2"
    :title="$t('communityLists.newToExplore')"
    :see-more-url="localePath('/lists/community/new-to-explore')"
    see-more-align="end"
  >
    <FeedSlider
      :data="props.mediaLists"
      :skeletons-count="3"
      :is-loading="props.isLoading"
      :slide-width="396"
      :buttons-top-offset="142"
    >
      <template #slide="{ item }">
        <MediaListCard
          :class="$style.card"
          :list="item"
          hide-access-level
        />
      </template>

      <template #skeleton>
        <MediaListCardSkeleton :class="$style.card" />
      </template>
    </FeedSlider>
  </UiSectionWithSeeMore>
</template>

<style module lang="scss">
.card {
  height: 100%;
}
</style>
