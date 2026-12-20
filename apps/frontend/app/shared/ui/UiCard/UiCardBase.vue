<script lang="ts" setup>
import { NuxtLink } from "#components"

export interface UiCardBaseProps {
  width?: number | string
  height?: number | string
  linkUrl?: string
  fullHeight?: boolean
  // For horizontal card only
  imageWidth?: number | string
  horizontal?: boolean
}

const props = defineProps<UiCardBaseProps>()
const slots = defineSlots()
</script>

<template>
  <div
    :class="[$style.wrapper, {
      [$style.horizontal]: props.horizontal,
      [$style.fullHeight]: props.fullHeight,
    }]"
    :style="{
      '--maxWidth': Number.isInteger(props.width) ? `${props.width}px` : (props.width || 'unset'),
      '--maxHeight': Number.isInteger(props.height) ? `${props.height}px` : (props.height || 'unset'),
      '--imageMaxWidth': Number.isInteger(props.imageWidth) ? `${props.imageWidth}px` : (props.imageWidth || 'unset'),
    }"
  >
    <template v-if="slots.precontent">
      <slot name="precontent" />
    </template>

    <div :class="$style.imageContainer">
      <component
        :is="!!props.linkUrl ? NuxtLink : 'div'"
        :class="$style.imageWrapper"
        :href="props.linkUrl ?? ''"
      >
        <slot name="image" />
      </component>

      <slot name="imageOverlay" />
    </div>

    <div :class="$style.info">
      <slot name="content" />
    </div>
  </div>
</template>

<style lang="scss" module>
@use "~/shared/styles/mixins" as *;
@use "~/shared/styles/breakpoints" as *;

@layer global, default;

@layer default {
  .wrapper {
    @include card();
    max-width: var(--maxWidth);
    max-height: var(--maxHeight);
    min-width: 0;

    &.horizontal {
      flex-direction: row;
      align-items: stretch;

      .imageContainer {
        max-width: var(--imageMaxWidth);
      }

      .info {
        display: flex;
        flex-direction: column;
      }
    }

    &.fullHeight {
      height: 100%;
    }

    .imageContainer {
      position: relative;
      display: flex;
      width: 100%;
      height: fit-content;
    }

    .imageWrapper {
      display: flex;
      width: 100%;
      border-radius: var(--s-border-radius-small);
      height: fit-content;
      position: relative;

      img {
        border-radius: var(--s-border-radius-small);
        object-fit: cover;
      }
    }

    .info {
      width: 100%;
      min-width: 0;
    }
  }
}
</style>
