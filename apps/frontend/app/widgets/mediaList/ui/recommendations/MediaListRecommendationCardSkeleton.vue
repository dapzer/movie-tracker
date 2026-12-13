<script setup lang="ts">
import { UiSkeleton } from "~/shared/ui/UiSkeleton"
</script>

<template>
  <div :class="$style.wrapper">
    <UiSkeleton :class="$style.poster" />
    <div :class="$style.content">
      <div :class="$style.heading">
        <div :class="$style.titleWrapper">
          <UiSkeleton :class="[$style.titleLine, $style.long]" />
          <UiSkeleton :class="$style.titleLine" />
        </div>
        <div :class="$style.tags">
          <UiSkeleton :class="$style.tag" />
          <UiSkeleton :class="[$style.tag, $style.wide]" />
        </div>
      </div>
      <div :class="$style.description">
        <UiSkeleton
          v-for="index in 4"
          :key="index"
          :class="[$style.descriptionLine, { [$style.short]: index === 4 }]"
        />
      </div>
      <div :class="$style.actions">
        <UiSkeleton :class="$style.action" />
        <UiSkeleton :class="$style.actionIcon" />
      </div>
    </div>
  </div>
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

.poster {
  flex-shrink: 0;
  width: 146px;
  max-width: none;
  height: 226px;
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

.heading {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.titleWrapper {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.titleLine {
  width: 112px;
  height: 18px;

  &.long {
    width: 100%;
  }
}

.tags {
  display: flex;
  gap: 4px;
}

.tag {
  width: 53px;
  height: 20px;
  border-radius: 100px;

  &.wide {
    width: 63px;
  }
}

.description {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-right: 4px;
}

.descriptionLine {
  width: 100%;
  height: 10px;

  &.short {
    width: 65%;
  }
}

.actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: auto;
}

.action {
  width: 118px;
  height: 32px;
}

.actionIcon {
  width: 32px;
  height: 32px;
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

  .poster {
    width: 123px;
    height: 190px;
  }

  .content {
    gap: 12px;
    min-height: 190px;
    padding: 4px 0;
  }

  .heading {
    gap: 8px;
  }

  .description {
    > :nth-child(4) {
      display: none;
    }

    > :nth-child(3) {
      width: 65%;
    }
  }
}
</style>
