<script setup lang="ts">
import { UiButton } from "~/shared/ui/UiButton"
import { UiTypography } from "~/shared/ui/UiTypography"

const emits = defineEmits<{
  (event: "cancel"): void
}>()
</script>

<template>
  <section :class="$style.wrapper">
    <div :class="$style.content">
      <UiTypography variant="subheading">
        {{ $t("mediaList.recommendations.generating.title") }}
      </UiTypography>
      <UiTypography variant="description">
        {{ $t("mediaList.recommendations.generating.description") }}
      </UiTypography>
    </div>
    <UiButton
      :class="$style.cancelButton"
      variant="text"
      scheme="link"
      @click="emits('cancel')"
    >
      {{ $t("ui.actions.cancel") }}
    </UiButton>
    <div
      :class="$style.progressTrack"
      aria-hidden="true"
    >
      <div :class="$style.progressValue" />
    </div>
  </section>
</template>

<style module lang="scss">
@use "~/shared/styles/mixins" as *;

.wrapper {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  width: 100%;
  padding: 20px;
  overflow: hidden;
  border: 1px solid var(--c-white-10);
  border-radius: var(--s-border-radius-super-huge);
  background: var(--c-profile-background-gradient);
}

.content {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cancelButton {
  flex-shrink: 0;
}

.progressTrack {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 4px;
  overflow: hidden;
  background: var(--c-white-10);
}

.progressValue {
  width: 35%;
  height: 100%;
  background: var(--c-label-link);
  animation: progress-indeterminate 1.8s ease-in-out infinite;
}

@keyframes progress-indeterminate {
  0% {
    transform: translateX(-100%);
  }

  100% {
    transform: translateX(300%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .progressValue {
    animation: none;
    width: 100%;
    opacity: 0.6;
  }
}

@include mobilePlusDevice {
  .wrapper {
    align-items: flex-end;
    flex-direction: column;
    gap: 16px;
    padding: 16px;
  }

  .content {
    gap: 8px;
    width: 100%;
  }
}
</style>
