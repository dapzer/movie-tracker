<script lang="ts" setup>
import { NuxtLink } from "#components"
import { useLocalePath } from "#i18n"
import { useI18n, useSeoMeta } from "#imports"
import { computed } from "vue"
import { useRoute } from "vue-router"
import { useGetMediaListByIdApi } from "~/api/mediaLists/useMediaListsApi"
import { useAuth } from "~/shared/composables/useAuth"
import { useProtectedRoute } from "~/shared/composables/useProtectedRoute"
import { UiAttention } from "~/shared/ui/UiAttention"
import { UiBackLink } from "~/shared/ui/UiBackLink"
import { UiContainer } from "~/shared/ui/UiContainer"
import { UiLoadingIndicator } from "~/shared/ui/UiLoadingIndicator"
import { UiTypography } from "~/shared/ui/UiTypography"
import { checkIsAuthError } from "~/shared/utils/checkIsAuthError"
import { getShortText } from "~/shared/utils/getShortText"
import { MediaListRecommendations } from "~/widgets/mediaList"

const { t } = useI18n()
const route = useRoute()
const localePath = useLocalePath()
const mediaListHumanFriendlyId = route.params.mediaListId as string

useProtectedRoute()

const { isInitialLoadingProfile, profile } = useAuth()
const getMediaListByIdApi = useGetMediaListByIdApi(mediaListHumanFriendlyId, {
  retry: false,
  retryOnMount: false,
})
await getMediaListByIdApi.suspense()

const currentMediaList = computed(() => getMediaListByIdApi.data.value)
const isUserListOwner = computed(() => {
  return Boolean(currentMediaList.value && profile.value && currentMediaList.value.userId === profile.value.id)
})
const isNotPublicList = computed(() => {
  return getMediaListByIdApi.error.value && checkIsAuthError(getMediaListByIdApi.error.value)
})
const isLoading = computed(() => getMediaListByIdApi.isLoading.value || isInitialLoadingProfile.value)
const listDetailsUrl = computed(() => localePath(`/lists/details/${mediaListHumanFriendlyId}`))
const listTitle = computed(() => {
  return getShortText(currentMediaList.value?.title, 12) || t("mediaList.favorites")
})

useSeoMeta({
  robots: "noindex, nofollow",
  titleTemplate(titleChunk) {
    return `${t("mediaList.recommendations.pageTitle", { title: listTitle.value })} | ${titleChunk}`
  },
  ogTitle() {
    return `%s | ${t("mediaList.recommendations.pageTitle", { title: listTitle.value })}`
  },
})
</script>

<template>
  <UiContainer :class="$style.wrapper">
    <UiAttention
      v-if="isNotPublicList || (!isLoading && !isUserListOwner)"
      :title="$t('mediaList.noPermission')"
    >
      <UiTypography
        :to="listDetailsUrl"
        variant="label"
        :as="NuxtLink"
        schema="link"
      >
        {{ $t("ui.back") }}
      </UiTypography>
    </UiAttention>

    <div
      v-else-if="isLoading"
      :class="$style.loading"
    >
      <UiLoadingIndicator :size="32" />
    </div>

    <div
      v-else-if="currentMediaList && isUserListOwner"
      :class="$style.content"
    >
      <UiBackLink :url="listDetailsUrl" />
      <MediaListRecommendations :media-list="currentMediaList" />
    </div>
  </UiContainer>
</template>

<style lang="scss" module>
@use "~/shared/styles/mixins" as *;

.wrapper {
  margin-top: 20px;
}

.content {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.loading {
  display: flex;
  justify-content: center;
  padding: 70px 0;
}

@include mobilePlusDevice {
  .content {
    gap: 16px;
  }
}
</style>
