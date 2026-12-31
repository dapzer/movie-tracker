import { defineNuxtPlugin } from "#app"
import { umTrackView } from "#imports"
import { load as loadBotd } from "@fingerprintjs/botd"

function isObviousBot(): boolean {
  if (navigator.webdriver) {
    return true
  }

  if (/HeadlessChrome|PhantomJS|Puppeteer|Playwright|Lighthouse/i.test(navigator.userAgent)) {
    return true
  }

  const browserWindow = window as unknown as Record<string, unknown>

  return [
    "_phantom",
    "callPhantom",
    "__nightmare",
    "Cypress",
    "__playwright__binding__",
    "__pwInitScripts",
    "domAutomation",
    "domAutomationController",
  ].some(key => Boolean(browserWindow[key]))
}

export default defineNuxtPlugin({
  name: "umami-human-tracking",
  parallel: true,
  setup(nuxtApp) {
    if (isObviousBot()) {
      return
    }

    let botCheckStatus: "pending" | "human" | "bot" = "pending"
    let isPageReady = false
    let lastTrackedHref: string | null = null
    let pendingTrackTimer: ReturnType<typeof setTimeout> | null = null

    function clearPendingTrack() {
      if (pendingTrackTimer !== null) {
        clearTimeout(pendingTrackTimer)
        pendingTrackTimer = null
      }
    }

    function scheduleTrackView() {
      if (!isPageReady || botCheckStatus !== "human") {
        return
      }

      const currentHref = window.location.href
      if (lastTrackedHref === currentHref) {
        return
      }

      clearPendingTrack()
      pendingTrackTimer = setTimeout(() => {
        pendingTrackTimer = null

        if (botCheckStatus !== "human") {
          return
        }

        const targetHref = window.location.href
        if (lastTrackedHref === targetHref) {
          return
        }

        lastTrackedHref = targetHref
        void umTrackView()
      }, 250)
    }

    nuxtApp.hook("app:mounted", () => {
      isPageReady = true
      scheduleTrackView()
    })

    nuxtApp.hook("page:finish", () => {
      isPageReady = true
      scheduleTrackView()
    })

    void loadBotd()
      .then(botd => botd.detect())
      .then((result) => {
        if (result.bot) {
          botCheckStatus = "bot"
          clearPendingTrack()
          return
        }

        botCheckStatus = "human"
        scheduleTrackView()
      })
      .catch(() => {
        botCheckStatus = "human"
        scheduleTrackView()
      })
  },
})
