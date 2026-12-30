<script setup lang="ts">
import type { ManagedUserEntitiesStatsType } from "@movie-tracker/types"
import type { UsersTableHoverCardSection } from "~/features/users/ui/usersTable/UsersTableHoverCardContent.vue"
import type { UiIconName } from "~/shared/ui/UiIcon/UiIcon.vue"
import { useI18n } from "#imports"
import { computed } from "vue"
import UsersTableHoverCardContent from "~/features/users/ui/usersTable/UsersTableHoverCardContent.vue"
import { UiHoverCard } from "~/shared/ui/UiHoverCard"
import { UiIcon } from "~/shared/ui/UiIcon"
import { UiTag } from "~/shared/ui/UiTag"
import { getFormatedNumber } from "~/shared/utils/getFormatedNumber"

interface UsersTableEntitiesCellProps {
  entities: ManagedUserEntitiesStatsType
}

const props = defineProps<UsersTableEntitiesCellProps>()

const { t, locale } = useI18n()

function formatCompactCount(value: number) {
  if (value >= 1000) {
    return getFormatedNumber(value, 1)
  }

  return String(value)
}

function formatFullCount(value: number) {
  return value.toLocaleString(locale.value)
}

const primaryMetrics = computed<Array<{ key: string, icon: UiIconName, label: string, value: number }>>(() => [
  {
    key: "mediaLists",
    icon: "icon:list",
    label: t("users.entities.mediaLists"),
    value: props.entities.mediaListCount,
  },
  {
    key: "mediaItems",
    icon: "icon:list-logo",
    label: t("users.entities.mediaItems"),
    value: props.entities.mediaItemsCount,
  },
  {
    key: "mediaRatings",
    icon: "icon:rating-star",
    label: t("users.entities.mediaRatings"),
    value: props.entities.mediaRatingsCount,
  },
  {
    key: "releaseSubscriptions",
    icon: "icon:bell-outlined",
    label: t("users.entities.releaseSubscriptions"),
    value: props.entities.releaseSubscriptionsCount,
  },
])

const sections = computed<UsersTableHoverCardSection[]>(() => [
  {
    key: "library",
    title: t("users.entities.sections.library"),
    items: [
      {
        key: "mediaLists",
        icon: "icon:list",
        label: t("users.entities.mediaLists"),
        value: formatFullCount(props.entities.mediaListCount),
        hint: props.entities.publicMediaListCount > 0
          ? t("users.entities.publicListsHint", { count: props.entities.publicMediaListCount })
          : undefined,
        muted: props.entities.mediaListCount === 0,
      },
      {
        key: "mediaItems",
        icon: "icon:list-logo",
        label: t("users.entities.mediaItems"),
        value: formatFullCount(props.entities.mediaItemsCount),
        muted: props.entities.mediaItemsCount === 0,
      },
      {
        key: "mediaRatings",
        icon: "icon:rating-star",
        label: t("users.entities.mediaRatings"),
        value: formatFullCount(props.entities.mediaRatingsCount),
        muted: props.entities.mediaRatingsCount === 0,
      },
      {
        key: "releaseSubscriptions",
        icon: "icon:bell-outlined",
        label: t("users.entities.releaseSubscriptions"),
        value: formatFullCount(props.entities.releaseSubscriptionsCount),
        muted: props.entities.releaseSubscriptionsCount === 0,
      },
      {
        key: "tvEpisodeWatches",
        icon: "icon:play",
        label: t("users.entities.tvEpisodeWatches"),
        value: formatFullCount(props.entities.tvEpisodeWatchesCount),
        muted: props.entities.tvEpisodeWatchesCount === 0,
      },
      {
        key: "dataImports",
        icon: "icon:upload",
        label: t("users.entities.dataImports"),
        value: formatFullCount(props.entities.dataImportsCount),
        muted: props.entities.dataImportsCount === 0,
      },
    ],
  },
  {
    key: "social",
    title: t("users.entities.sections.social"),
    items: [
      {
        key: "mediaReviews",
        icon: "icon:reviews-outlined",
        label: t("users.entities.mediaReviews"),
        value: formatFullCount(props.entities.mediaReviewsCount),
        muted: props.entities.mediaReviewsCount === 0,
      },
      {
        key: "followers",
        icon: "icon:user",
        label: t("users.entities.followers"),
        value: formatFullCount(props.entities.followersCount),
        muted: props.entities.followersCount === 0,
      },
      {
        key: "following",
        icon: "icon:user",
        label: t("users.entities.following"),
        value: formatFullCount(props.entities.followingCount),
        muted: props.entities.followingCount === 0,
      },
      {
        key: "mediaListLikes",
        icon: "icon:like",
        label: t("users.entities.mediaListLikes"),
        value: formatFullCount(props.entities.mediaListLikesCount),
        muted: props.entities.mediaListLikesCount === 0,
      },
      {
        key: "mediaListViews",
        icon: "icon:eye",
        label: t("users.entities.mediaListViews"),
        value: formatFullCount(props.entities.mediaListViewsCount),
        muted: props.entities.mediaListViewsCount === 0,
      },
    ],
  },
  {
    key: "aiAndModeration",
    title: t("users.entities.sections.aiAndModeration"),
    items: [
      {
        key: "recommendationSessions",
        icon: "icon:sparkle",
        label: t("users.entities.recommendationSessions"),
        value: formatFullCount(props.entities.recommendationSessionsCount),
        muted: props.entities.recommendationSessionsCount === 0,
      },
      {
        key: "recommendationTotalTokens",
        icon: "icon:lightning",
        label: t("users.entities.recommendationTotalTokens"),
        value: formatFullCount(props.entities.recommendationTotalTokens),
        muted: props.entities.recommendationTotalTokens === 0,
      },
      {
        key: "bansCount",
        icon: "icon:error",
        label: t("users.entities.bansCount"),
        value: formatFullCount(props.entities.bansCount),
        muted: props.entities.bansCount === 0,
        danger: props.entities.bansCount > 0,
      },
    ],
  },
])
</script>

<template>
  <UiHoverCard
    align="start"
    side="bottom"
    :indent="8"
  >
    <template #trigger>
      <UiTag
        color="gray"
        variant="boxed"
        text-variant="labelSmall"
      >
        <span :class="$style.metrics">
          <span
            v-for="metric in primaryMetrics"
            :key="metric.key"
            :class="[$style.metric, { [$style.muted]: metric.value === 0 }]"
            :aria-label="`${metric.label}: ${metric.value}`"
          >
            <UiIcon
              :name="metric.icon"
              :size="14"
            />
            {{ formatCompactCount(metric.value) }}
          </span>
        </span>
      </UiTag>
    </template>

    <template #content>
      <UsersTableHoverCardContent :sections="sections" />
    </template>
  </UiHoverCard>
</template>

<style module lang="scss">
.metrics {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 2px;
}

.metric {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-variant-numeric: tabular-nums;
}

.muted {
  opacity: 0.45;
}
</style>
