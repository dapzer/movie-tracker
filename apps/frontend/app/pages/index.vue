<script lang="ts" setup>
import { Feed } from "~/widgets/feed"
</script>

<template>
  <Feed :class="$style.feed" />
</template>

<style lang="scss" module>
.feed {
  margin-top: 60px;
}
</style>
