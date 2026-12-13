<script setup lang="ts">
import type { TmdbMediaTypeEnum, TmdbSearchResponseResultItemType } from "@movie-tracker/types"
import { MovieCard } from "~/entities/movieCard"
import { MovieHoverMenu } from "~/entities/movieHoverMenu"

interface MovieCardWithHoverMenuProps {
  fullHeight?: boolean
  movie: TmdbSearchResponseResultItemType
  width?: number
  priority?: boolean
}

const props = defineProps<MovieCardWithHoverMenuProps>()
</script>

<template>
  <MovieCard
    :full-height="props.fullHeight"
    v-bind="$attrs"
    :movie="props.movie"
    :priority="props.priority"
  >
    <template #control>
      <MovieHoverMenu
        :media-id="props.movie.id"
        :media-type="props.movie.media_type as TmdbMediaTypeEnum"
        :title="props.movie.title || props.movie.name || props.movie.original_name"
      />
    </template>
  </MovieCard>
</template>

<style module lang="scss">
</style>
