<script setup lang="ts">
import type { MediaTypeEnum, TmdbMediaTypeEnum } from "@movie-tracker/types"
import { computed, useI18n } from "#imports"
import { useGetTmdbMovieDetailsApi } from "~/api/tmdb/useTmdbApi"
import AddMediaItemToListsForm from "~/entities/mediaList/ui/addMediaItemToLists/AddMediaItemToListsForm.vue"
import { useIsMobile } from "~/shared/composables/useIsMobile"
import { UiBottomDrawer } from "~/shared/ui/UiBottomDrawer"
import { UiModal } from "~/shared/ui/UiModal"

interface AddMediaItemToListsModalProps {
  mediaId: number
  mediaType: TmdbMediaTypeEnum | MediaTypeEnum
  title?: string
}

const props = defineProps<AddMediaItemToListsModalProps>()
const model = defineModel<boolean>()
const { locale, t } = useI18n()
const { isMobile } = useIsMobile()

const queries = computed(() => ({
  mediaType: props.mediaType,
  mediaId: props.mediaId,
  language: locale.value,
}))

const isDetailsQueryEnabled = computed(() => Boolean(model.value) && !props.title)
const tmdbGetMovieDetailsApi = useGetTmdbMovieDetailsApi(queries, isDetailsQueryEnabled)

const mediaTitle = computed(() => {
  return props.title || tmdbGetMovieDetailsApi.data.value?.title || tmdbGetMovieDetailsApi.data.value?.name || ""
})

const modalTitle = computed(() => {
  if (!mediaTitle.value) {
    return t("mediaList.addToList")
  }

  return t("mediaList.addToListTitle", { title: mediaTitle.value })
})
</script>

<template>
  <ClientOnly>
    <UiModal
      v-if="!isMobile"
      v-model="model"
      :title="modalTitle"
      :max-width="495"
    >
      <template #content>
        <AddMediaItemToListsForm
          :media-id="props.mediaId"
          :media-type="props.mediaType"
          @on-after-save="model = false"
        >
          <template #action>
            <slot name="action" />
          </template>
        </AddMediaItemToListsForm>
      </template>
    </UiModal>
    <UiBottomDrawer
      v-else
      v-model="model"
      :title="modalTitle"
    >
      <template #content>
        <AddMediaItemToListsForm
          :media-id="props.mediaId"
          :media-type="props.mediaType"
          @on-after-save="model = false"
        >
          <template #action>
            <slot name="action" />
          </template>
        </AddMediaItemToListsForm>
      </template>
    </UiBottomDrawer>
  </ClientOnly>
</template>

<style scoped lang="scss">

</style>
