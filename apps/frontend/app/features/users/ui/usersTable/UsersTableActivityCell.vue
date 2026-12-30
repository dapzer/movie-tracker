<script setup lang="ts">
import type { ManagedUserActivityType } from "@movie-tracker/types"
import type { UsersTableHoverCardSection } from "~/features/users/ui/usersTable/UsersTableHoverCardContent.vue"
import { useI18n } from "#imports"
import { computed } from "vue"
import UsersTableHoverCardContent from "~/features/users/ui/usersTable/UsersTableHoverCardContent.vue"
import { UiHoverCard } from "~/shared/ui/UiHoverCard"
import { UiTypography } from "~/shared/ui/UiTypography"
import { formatDateWithTime } from "~/shared/utils/formatDateWithTime"
import { getTimeSinceDate } from "~/shared/utils/getTimeSinceDate"

interface UsersTableActivityCellProps {
  activity: ManagedUserActivityType
  updatedAt: Date | string
}

const props = defineProps<UsersTableActivityCellProps>()

const { t, locale } = useI18n()

const lastSeenRelative = computed(() => {
  if (!props.activity.lastSeenAt) {
    return null
  }

  return getTimeSinceDate(props.activity.lastSeenAt, locale.value)
})

const sections = computed<UsersTableHoverCardSection[]>(() => [
  {
    key: "activity",
    items: [
      {
        key: "lastSeen",
        label: t("users.activity.lastSeen"),
        value: props.activity.lastSeenAt
          ? formatDateWithTime(props.activity.lastSeenAt, locale.value) || "—"
          : t("users.activity.never"),
        muted: !props.activity.lastSeenAt,
      },
      {
        key: "lastAction",
        label: t("users.activity.lastAction"),
        value: props.activity.lastMutatedAt
          ? formatDateWithTime(props.activity.lastMutatedAt, locale.value) || "—"
          : "—",
        muted: !props.activity.lastMutatedAt,
      },
      {
        key: "activeDays",
        label: t("users.activity.activeDays"),
        value: props.activity.activeDaysCount,
        muted: props.activity.activeDaysCount === 0,
      },
    ],
  },
  {
    key: "profile",
    items: [
      {
        key: "profileUpdated",
        label: t("users.activity.profileUpdated"),
        value: formatDateWithTime(props.updatedAt, locale.value) || "—",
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
      <UiTypography
        as="span"
        :variant="lastSeenRelative ? 'labelSmall' : 'description'"
        :class="$style.trigger"
        data-allow-mismatch
      >
        {{ lastSeenRelative || "—" }}
      </UiTypography>
    </template>

    <template #content>
      <UsersTableHoverCardContent :sections="sections" />
    </template>
  </UiHoverCard>
</template>

<style module lang="scss">
.trigger {
  border-bottom: 1px dashed var(--c-stroke);
}
</style>
