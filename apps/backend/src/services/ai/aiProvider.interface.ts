import type { AiModelType, AiProviderEnum, AiProviderModelConfig } from "@movie-tracker/types"
import type { z } from "zod"

export const AiProvidersSymbol = Symbol("AiProviders")

export interface AiProviderGenerationArgs {
  model: AiModelType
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

export type AiStructuredGenerationArgs<TSchema extends z.ZodType = z.ZodType>
  = Omit<AiProviderGenerationArgs, "schema" | "model">
    & AiProviderModelConfig
    & {
      schema: TSchema
    }

export interface AiProviderInterface {
  readonly name: AiProviderEnum
  generateStructured: (args: AiProviderGenerationArgs) => Promise<unknown>
}
