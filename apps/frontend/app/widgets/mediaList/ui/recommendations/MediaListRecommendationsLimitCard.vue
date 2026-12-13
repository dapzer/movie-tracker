<script setup lang="ts">
import type { MediaListRecommendationsLimitType } from "@movie-tracker/types"
import { useI18n } from "#imports"
import { useNow } from "@vueuse/core"
import { computed } from "vue"
import { UiIcon } from "~/shared/ui/UiIcon"
import { UiTypography } from "~/shared/ui/UiTypography"

interface MediaListRecommendationsLimitCardProps {
  limit: MediaListRecommendationsLimitType
}

const props = defineProps<MediaListRecommendationsLimitCardProps>()
const { t } = useI18n()
const now = useNow({ interval: 30_000 })

const resetDuration = computed(() => {
  const totalMinutes = Math.max(0, Math.ceil((new Date(props.limit.resetAt).getTime() - now.value.getTime()) / 60_000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  return hours > 0
    ? t("mediaList.recommendations.limit.resetDurationHours", { hours, minutes })
    : t("mediaList.recommendations.limit.resetDurationMinutes", { minutes: totalMinutes })
})
</script>

<template>
  <div :class="$style.wrapper">
    <div :class="$style.primaryRow">
      <UiIcon
        :class="$style.lightningIcon"
        name="icon:lightning"
        :size="18"
      />
      <UiTypography variant="label">
        {{ $t("mediaList.recommendations.limit.remaining", {
          remaining: props.limit.remaining,
          limit: props.limit.limit,
        }) }}
      </UiTypography>
    </div>
    <div :class="$style.secondaryRow">
      <UiIcon
        :class="$style.clockIcon"
        name="icon:clock-outlined"
        :size="16"
      />
      <UiTypography
        variant="badge"
        data-allow-mismatch
      >
        {{ $t("mediaList.recommendations.limit.resetsIn", { time: resetDuration }) }}
      </UiTypography>
    </div>
  </div>
</template>

<style module lang="scss">
@use "~/shared/styles/mixins" as *;

.wrapper {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: 4px;
  padding: 14px 16px 14px 14px;
  border-radius: var(--s-border-radius-super-huge);
  background: var(--c-blue-15);
}

.primaryRow,
.secondaryRow {
  display: flex;
  align-items: center;
}

.primaryRow {
  gap: 6px;
  padding-bottom: 4px;
}

.lightningIcon {
  color: var(--c-label-secondary);
}

.secondaryRow {
  gap: 4px;
  color: var(--c-white-75);

  p {
    color: var(--c-white-75);
  }
}

.clockIcon {
  color: var(--c-white-50);
}

@include mobilePlusDevice {
  .wrapper {
    width: 100%;
    padding: 12px 16px;
    box-sizing: border-box;
  }
}
</style>
