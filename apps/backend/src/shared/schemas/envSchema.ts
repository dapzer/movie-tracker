import { z } from "zod"

const zNumber = z
  .string()
  .transform((value) => {
    const parsedValue = Number.parseFloat(value)
    if (Number.isNaN(parsedValue)) {
      throw new TypeError(`Invalid number: ${value}`)
    }
    return parsedValue
  })

const zBoolean = z
  .string()
  .optional()
  .transform((value) => {
    if (value === "true") {
      return true
    }
    if (value === "false") {
      return false
    }
    throw new TypeError(`Invalid boolean: ${value}`)
  })

export const AI_PROVIDER_NAMES = ["opencode-go", "openrouter"] as const

export const AI_PROVIDER_DEFAULTS = {
  provider: "opencode-go" as const,
  opencodeGo: {
    apiUrl: "https://opencode.ai/inference/go/openai/v1",
    model: "deepseek-v4.1-flash",
    timeoutMs: 300000,
  },
  openRouter: {
    apiUrl: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4o-mini",
    timeoutMs: 60000,
  },
} as const

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  API_BASE_URL: z.string(),
  PORT: zNumber.default(1337),
  AUTH_REDIRECT_URL: z.string(),
  CLIENT_BASE_URL: z.string(),
  REDIS_URL: z.string(),
  OTELCOL_URL: z.string().optional(),

  GENERATE_SITEMAP: z.string(),
  GITHUB_CLIENT_ID: z.string(),
  GITHUB_CLIENT_SECRET: z.string(),
  GOOGLE_CLIENT_ID: z.string(),
  GOOGLE_CLIENT_SECRET: z.string(),
  VK_CLIENT_ID: z.string(),
  VK_CLIENT_SECRET: z.string(),
  YANDEX_CLIENT_ID: z.string(),
  YANDEX_CLIENT_SECRET: z.string(),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_KEY: z.string().optional(),
  SUPPORT_EMAIL_ADDRESS: z.string().optional(),

  TMDB_API_URL: z.string(),
  TMDB_FILES_API_URL: z.string(),
  TMDB_IMAGE_API_URL: z.string(),
  TMDB_API_KEY: z.string(),

  AI_PROVIDER: z.enum(AI_PROVIDER_NAMES).default(AI_PROVIDER_DEFAULTS.provider),
  OPENCODE_GO_API_KEY: z.string().optional(),
  OPENCODE_GO_API_URL: z.url().default(AI_PROVIDER_DEFAULTS.opencodeGo.apiUrl),
  OPENCODE_GO_MODEL: z.string().default(AI_PROVIDER_DEFAULTS.opencodeGo.model),
  OPENCODE_GO_TIMEOUT_MS: zNumber.default(AI_PROVIDER_DEFAULTS.opencodeGo.timeoutMs),

  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_API_URL: z.url().default(AI_PROVIDER_DEFAULTS.openRouter.apiUrl),
  OPENROUTER_MODEL: z.string().default(AI_PROVIDER_DEFAULTS.openRouter.model),
  OPENROUTER_TIMEOUT_MS: zNumber.default(AI_PROVIDER_DEFAULTS.openRouter.timeoutMs),

  MEDIA_REVIEWS_MODERATION_REQUIRED: zBoolean.default(false),
})
