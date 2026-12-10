<script setup lang="ts">
import { useI18n } from "#imports"
import { computed } from "vue"
import { UiAttention } from "~/shared/ui/UiAttention"
import { UiButton } from "~/shared/ui/UiButton"
import { UiIcon } from "~/shared/ui/UiIcon"

interface MediaListRecommendationsEmptyStateProps {
  disabled: boolean
  isListEmpty?: boolean
  isLimitReached?: boolean
}

const props = defineProps<MediaListRecommendationsEmptyStateProps>()
const emits = defineEmits<{
  (event: "generate"): void
}>()

const { t } = useI18n()

const title = computed(() => {
  return props.isListEmpty
    ? t("mediaList.recommendations.emptyList.title")
    : t("mediaList.recommendations.empty.title")
})

const description = computed(() => {
  if (props.isListEmpty) {
    return t("mediaList.recommendations.emptyList.description")
  }
  if (props.isLimitReached) {
    return t("mediaList.recommendations.errors.rateLimit")
  }

  return t("mediaList.recommendations.empty.description")
})
</script>

<template>
  <UiAttention
    :class="$style.wrapper"
    :title="title"
    :description="description"
  >
    <UiButton
      v-if="!props.isListEmpty"
      :class="$style.action"
      variant="text"
      scheme="link"
      :disabled="props.disabled"
      with-icon
      @click="emits('generate')"
    >
      <UiIcon
        name="icon:sparkle"
        :size="18"
      />
      {{ $t("mediaList.recommendations.generate") }}
    </UiButton>
  </UiAttention>
</template>

<style module lang="scss">
@use "~/shared/styles/mixins" as *;

.wrapper {
  max-width: 520px;
  padding-bottom: 70px;
}

.action {
  gap: 6px;
}

@include mobilePlusDevice {
  .wrapper {
    --indent: 48px;
    padding-bottom: 48px;
  }
}
</style>
