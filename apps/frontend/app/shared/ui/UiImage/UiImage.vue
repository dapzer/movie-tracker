<script lang="ts" setup>
import { computed, ref, watch } from "vue"

interface UiImageProps {
  fallbackSrc?: string
  src?: string
  width?: string | number
  height?: string | number
  loading?: "lazy" | "eager"
  fetchpriority?: "high" | "low" | "auto"
  alt: string
}

const props = withDefaults(defineProps<UiImageProps>(), {
  loading: "lazy",
})

const DEFAULT_FALLBACK_SRC = "/defaultMoviePoster.svg"

const hasError = ref(false)

watch(
  () => props.src,
  () => {
    hasError.value = false
  },
)

const imageSrc = computed(() => {
  if (!props.src || hasError.value) {
    return props.fallbackSrc || DEFAULT_FALLBACK_SRC
  }

  return props.src
})

function handleImageLoadingError() {
  hasError.value = true
}
</script>

<template>
  <img
    :class="$style.body"
    :src="imageSrc"
    :width="props.width"
    :height="props.height"
    :loading="props.loading"
    :fetchpriority="props.fetchpriority"
    decoding="async"
    :alt="props.alt"
    @error="handleImageLoadingError"
  >
</template>

<style module lang="css">
.body {
  color: transparent;
}
</style>
