<script setup lang="ts">
import type { UiIconName } from "~/shared/ui/UiIcon/UiIcon.vue"
import { UiDivider } from "~/shared/ui/UiDivider"
import { UiIcon } from "~/shared/ui/UiIcon"
import { UiTypography } from "~/shared/ui/UiTypography"

export interface UsersTableHoverCardItem {
  key: string
  label: string
  value: string | number
  icon?: UiIconName
  hint?: string
  muted?: boolean
  danger?: boolean
}

export interface UsersTableHoverCardSection {
  key: string
  title?: string
  items: UsersTableHoverCardItem[]
}

interface UsersTableHoverCardContentProps {
  sections: UsersTableHoverCardSection[]
}

const props = defineProps<UsersTableHoverCardContentProps>()
</script>

<template>
  <div :class="$style.card">
    <template
      v-for="(section, index) in props.sections"
      :key="section.key"
    >
      <UiDivider v-if="index > 0" />

      <div :class="$style.section">
        <UiTypography
          v-if="section.title"
          variant="badge"
          :class="$style.sectionTitle"
        >
          {{ section.title }}
        </UiTypography>

        <div
          v-for="item in section.items"
          :key="item.key"
          :class="$style.row"
        >
          <div :class="$style.rowLabel">
            <UiIcon
              v-if="item.icon"
              :name="item.icon"
              :size="14"
              :class="$style.rowIcon"
            />
            <UiTypography
              as="span"
              variant="description"
            >
              {{ item.label }}
            </UiTypography>
          </div>

          <div :class="$style.rowValueGroup">
            <UiTypography
              v-if="item.hint"
              as="span"
              variant="description"
            >
              ({{ item.hint }})
            </UiTypography>
            <UiTypography
              as="span"
              :variant="item.muted ? 'description' : 'labelSmall'"
              :schema="item.danger ? 'tertiary' : undefined"
              :class="[$style.tabular, { [$style.muted]: item.muted }]"
            >
              {{ item.value }}
            </UiTypography>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style module lang="scss">
.card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 260px;
}

.section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sectionTitle {
  color: var(--c-description);
  text-transform: uppercase;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.rowLabel {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.rowIcon {
  color: var(--c-description);
  flex-shrink: 0;
}

.rowValueGroup {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.tabular {
  font-variant-numeric: tabular-nums;
}

.muted {
  opacity: 0.45;
}
</style>
