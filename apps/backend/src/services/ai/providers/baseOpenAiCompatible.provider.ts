import { AiModelType, AiProviderEnum, AiTokenUsageType, AiUsageEventType } from "@movie-tracker/types"
import { FetchClient, FetchError, HttpStatus } from "@movie-tracker/utils"
import { Logger } from "@nestjs/common"
import { z } from "zod"
import {
  AiProviderGenerationArgs,
  AiProviderInterface,
} from "@/services/ai/aiProvider.interface"
import {
  AiProviderConfigurationError,
  AiProviderEmptyResponseError,
  AiProviderInvalidResponseError,
  AiProviderRequestError,
  AiProviderTokenLimitError,
} from "@/shared/errors/ai"

const openAiChatCompletionResponseSchema = z.object({
  choices: z.array(z.object({
    finish_reason: z.string().nullish(),
    message: z.object({
      content: z.string().nullish(),
      refusal: z.string().nullish(),
    }),
  })).optional(),
  error: z.object({
    message: z.string().optional(),
  }).optional(),
  usage: z.object({
    prompt_tokens: z.number().optional(),
    completion_tokens: z.number().optional(),
    total_tokens: z.number().optional(),
    prompt_cache_hit_tokens: z.number().optional(),
    prompt_tokens_details: z.object({
      cached_tokens: z.number().optional(),
    }).optional(),
  }).optional(),
})

type OpenAiChatCompletionResponse = z.infer<typeof openAiChatCompletionResponseSchema>

export interface BaseOpenAiCompatibleProviderConfig {
  name: AiProviderEnum
  displayName: string
  apiKey?: string
  apiUrl?: string
  defaultApiUrl: string
  timeoutMs?: number | string
  defaultTimeoutMs: number
  defaultHeaders?: Record<string, string>
}

export abstract class BaseOpenAiCompatibleProvider implements AiProviderInterface {
  readonly name: AiProviderEnum
  protected readonly logger: Logger
  protected readonly client: FetchClient
  protected readonly apiKey?: string
  protected readonly timeoutMs: number
  private readonly displayName: string

  protected constructor(config: BaseOpenAiCompatibleProviderConfig) {
    this.name = config.name
    this.displayName = config.displayName
    this.logger = new Logger(config.displayName)

    const configuredApiUrl = config.apiUrl || config.defaultApiUrl
    const normalizedApiUrl = configuredApiUrl.replace(/\/+$/, "")
    const baseUrl = normalizedApiUrl.endsWith("/chat/completions")
      ? normalizedApiUrl.slice(0, -"/chat/completions".length)
      : normalizedApiUrl
    const configuredTimeout = Number(config.timeoutMs ?? config.defaultTimeoutMs)

    this.apiKey = config.apiKey
    this.timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0
      ? configuredTimeout
      : config.defaultTimeoutMs

    this.client = new FetchClient({
      baseUrl,
      headers: {
        Authorization: `Bearer ${this.apiKey ?? ""}`,
        ...config.defaultHeaders,
      },
    })
  }

  protected getExtraHeaders(_args: AiProviderGenerationArgs): Record<string, string> {
    return {}
  }

  protected getExtraBody(_args: AiProviderGenerationArgs): Record<string, unknown> {
    return {}
  }

  protected createRequestOptions(args: AiProviderGenerationArgs) {
    const extraHeaders = this.getExtraHeaders(args)
    const retries = args.retryCount ?? 1

    return {
      ...(Object.keys(extraHeaders).length > 0 ? { headers: extraHeaders } : {}),
      signal: AbortSignal.timeout(this.timeoutMs),
      retries: {
        [HttpStatus.TOO_MANY_REQUESTS]: retries,
        [HttpStatus.SERVICE_UNAVAILABLE]: retries,
      },
    }
  }

  protected async sendChatCompletion(
    requestBody: Record<string, unknown>,
    args: AiProviderGenerationArgs,
  ): Promise<unknown> {
    return this.client.post<unknown>("chat/completions", requestBody, this.createRequestOptions(args))
  }

  private assertConfigured(model: string): void {
    if (!this.apiKey) {
      throw new AiProviderConfigurationError({ message: `${this.displayName} API key is not configured.` })
    }

    if (!model) {
      throw new AiProviderConfigurationError({ message: `${this.displayName} model is not specified.` })
    }
  }

  private buildRequestBody(args: AiProviderGenerationArgs): Record<string, unknown> {
    return {
      model: args.model,
      messages: [
        { role: "system", content: args.systemPrompt },
        { role: "user", content: args.userPrompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: args.schemaName,
          strict: true,
          schema: args.schema,
        },
      },
      ...this.getExtraBody(args),
      temperature: args.temperature ?? 0.9,
      max_tokens: args.maxTokens,
      stream: false,
    }
  }

  private async executeChatCompletion(args: AiProviderGenerationArgs): Promise<unknown> {
    try {
      return await this.sendChatCompletion(this.buildRequestBody(args), args)
    }
    catch (error) {
      const status = error instanceof FetchError ? error.statusCode : undefined
      const upstreamMessage = error instanceof Error ? error.message : String(error)

      this.logger.warn({
        provider: this.name,
        model: args.model,
        schemaName: args.schemaName,
        status,
        upstreamMessage,
      }, "AI provider request failed")

      throw new AiProviderRequestError({
        cause: error,
        details: {
          provider: this.name,
          model: args.model,
          upstreamMessage,
          ...(status !== undefined ? { status } : {}),
        },
      })
    }
  }

  private normalizeTokenCount(value?: number): number {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return 0
    }

    return Math.max(0, Math.trunc(value))
  }

  private extractTokenUsage(response: OpenAiChatCompletionResponse): AiTokenUsageType | undefined {
    const usage = response.usage
    if (!usage) {
      return undefined
    }

    const promptTokens = this.normalizeTokenCount(usage.prompt_tokens)
    const cachedTokens = this.normalizeTokenCount(
      usage.prompt_tokens_details?.cached_tokens ?? usage.prompt_cache_hit_tokens,
    )
    const completionTokens = this.normalizeTokenCount(usage.completion_tokens)
    const totalTokens = usage.total_tokens !== undefined
      ? this.normalizeTokenCount(usage.total_tokens)
      : promptTokens + completionTokens

    if (promptTokens === 0 && cachedTokens === 0 && completionTokens === 0 && totalTokens === 0) {
      return undefined
    }

    return {
      promptTokens,
      cachedTokens,
      completionTokens,
      totalTokens,
    }
  }

  private parseChatCompletionResponse(
    response: unknown,
    args: {
      model: AiModelType
      schemaName: string
      onUsage?: (usage: AiUsageEventType) => void
    },
  ): OpenAiChatCompletionResponse {
    const parsed = openAiChatCompletionResponseSchema.safeParse(response)
    if (!parsed.success) {
      throw new AiProviderInvalidResponseError({
        cause: parsed.error,
        details: { provider: this.name, model: args.model, schemaName: args.schemaName },
      })
    }

    if (parsed.data.error) {
      throw new AiProviderRequestError({
        message: `${this.displayName} returned an error response.`,
        details: {
          provider: this.name,
          model: args.model,
          upstreamMessage: parsed.data.error.message,
        },
      })
    }

    const tokenUsage = this.extractTokenUsage(parsed.data)
    if (tokenUsage) {
      this.logger.debug({
        provider: this.name,
        model: args.model,
        schemaName: args.schemaName,
        promptTokens: tokenUsage.promptTokens,
        cachedTokens: tokenUsage.cachedTokens,
        completionTokens: tokenUsage.completionTokens,
        totalTokens: tokenUsage.totalTokens,
      }, "AI provider usage")

      if (args.onUsage) {
        try {
          args.onUsage({
            provider: this.name,
            model: args.model,
            ...tokenUsage,
          })
        }
        catch (error) {
          this.logger.warn({
            err: error,
            provider: this.name,
            model: args.model,
            schemaName: args.schemaName,
          }, "AI usage callback failed")
        }
      }
    }

    return parsed.data
  }

  private extractStructuredContent(response: OpenAiChatCompletionResponse, schemaName: string): unknown {
    const choice = response.choices?.[0]
    const message = choice?.message
    const refused = Boolean(message?.refusal)
    const finishReason = choice?.finish_reason

    if (refused) {
      throw new AiProviderEmptyResponseError({
        details: { provider: this.name, finishReason, refused: true },
      })
    }

    if (finishReason === "length") {
      throw new AiProviderTokenLimitError({
        details: { provider: this.name, finishReason, refused: false },
      })
    }

    if (!message?.content) {
      throw new AiProviderEmptyResponseError({
        details: { provider: this.name, finishReason, refused: false },
      })
    }

    try {
      return JSON.parse(message.content) as unknown
    }
    catch (error) {
      throw new AiProviderInvalidResponseError({
        cause: error,
        details: { provider: this.name, schemaName },
      })
    }
  }

  async generateStructured(args: AiProviderGenerationArgs): Promise<unknown> {
    this.assertConfigured(args.model)
    const rawResponse = await this.executeChatCompletion(args)
    const parsedResponse = this.parseChatCompletionResponse(rawResponse, {
      model: args.model,
      schemaName: args.schemaName,
      onUsage: args.onUsage,
    })
    return this.extractStructuredContent(parsedResponse, args.schemaName)
  }
}
