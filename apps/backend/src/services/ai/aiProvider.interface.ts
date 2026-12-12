import type { z } from "zod"
import type { AI_PROVIDER_NAMES } from "@/shared/schemas/envSchema"

export const AiProvidersSymbol = Symbol("AiProviders")

export type AiProviderName = (typeof AI_PROVIDER_NAMES)[number]

export interface AiProviderGenerationArgs {
  systemPrompt: string
  userPrompt: string
  schemaName: string
  schema: Record<string, unknown>
  cacheKey?: string
  temperature?: number
  maxTokens?: number
  disableReasoning?: boolean
  retryCount?: number
}

export interface AiStructuredGenerationArgs<TSchema extends z.ZodType = z.ZodType>
  extends Omit<AiProviderGenerationArgs, "schema"> {
  schema: TSchema
  provider?: AiProviderName
}

export interface AiStructuredClientInterface {
  generateStructured: <TSchema extends z.ZodType>(
    args: AiStructuredGenerationArgs<TSchema>,
  ) => Promise<z.infer<TSchema>>
}

export interface AiProviderInterface {
  readonly name: AiProviderName
  generateStructured: (args: AiProviderGenerationArgs) => Promise<unknown>
}
