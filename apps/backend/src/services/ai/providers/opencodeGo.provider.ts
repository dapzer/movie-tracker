import { randomUUID } from "node:crypto"
import { AiProviderEnum } from "@movie-tracker/types"
import { FetchError, HttpStatus } from "@movie-tracker/utils"
import { Injectable } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { AiProviderGenerationArgs } from "@/services/ai/aiProvider.interface"
import { BaseOpenAiCompatibleProvider } from "@/services/ai/providers/baseOpenAiCompatible.provider"
import { AI_PROVIDER_DEFAULTS } from "@/shared/schemas/envSchema"

@Injectable()
export class OpenCodeGoProvider extends BaseOpenAiCompatibleProvider {
  constructor(configService: ConfigService) {
    super({
      name: AiProviderEnum.OPENCODE_GO,
      displayName: "OpenCode Go",
      apiKey: configService.get<string>("OPENCODE_GO_API_KEY"),
      apiUrl: configService.get<string>("OPENCODE_GO_API_URL"),
      defaultApiUrl: AI_PROVIDER_DEFAULTS.opencodeGo.apiUrl,
      timeoutMs: configService.get<number>("OPENCODE_GO_TIMEOUT_MS"),
      defaultTimeoutMs: AI_PROVIDER_DEFAULTS.opencodeGo.timeoutMs,
      defaultHeaders: {
        "User-Agent": "movie-tracker/1.0",
      },
    })
  }

  protected override getExtraHeaders(args: AiProviderGenerationArgs): Record<string, string> {
    const sessionId = args.cacheKey
      ? (args.cacheKey.startsWith("ses_") ? args.cacheKey : `ses_${args.cacheKey}`)
      : `ses_${randomUUID()}`

    return {
      "x-opencode-session": sessionId,
    }
  }

  protected override getExtraBody(args: AiProviderGenerationArgs): Record<string, unknown> {
    return {
      reasoning_effort: args.disableReasoning ? "low" : undefined,
    }
  }

  protected override async sendChatCompletion(
    requestBody: Record<string, unknown>,
    args: AiProviderGenerationArgs,
  ): Promise<unknown> {
    try {
      return await super.sendChatCompletion(requestBody, args)
    }
    catch (error) {
      if (
        !(error instanceof FetchError)
        || error.statusCode !== HttpStatus.BAD_REQUEST
        || !/response_format.*unavailable/i.test(error.message)
      ) {
        throw error
      }

      this.logger.warn(
        { schemaName: args.schemaName },
        "Structured json_schema response_format is unavailable, falling back to json_object",
      )

      return super.sendChatCompletion({
        ...requestBody,
        messages: [
          {
            role: "system",
            content: `${args.systemPrompt}\nReturn a JSON object matching this JSON Schema: ${JSON.stringify(args.schema)}`,
          },
          { role: "user", content: args.userPrompt },
        ],
        response_format: { type: "json_object" },
      }, args)
    }
  }
}
