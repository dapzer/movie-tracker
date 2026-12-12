import { AiProviderEnum } from "@movie-tracker/types"
import { Injectable } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { AiProviderGenerationArgs } from "@/services/ai/aiProvider.interface"
import { BaseOpenAiCompatibleProvider } from "@/services/ai/providers/baseOpenAiCompatible.provider"
import { AI_PROVIDER_DEFAULTS } from "@/shared/schemas/envSchema"

@Injectable()
export class OpenRouterProvider extends BaseOpenAiCompatibleProvider {
  constructor(configService: ConfigService) {
    super({
      name: AiProviderEnum.OPENROUTER,
      displayName: "OpenRouter",
      apiKey: configService.get<string>("OPENROUTER_API_KEY"),
      apiUrl: configService.get<string>("OPENROUTER_API_URL"),
      defaultApiUrl: AI_PROVIDER_DEFAULTS.openRouter.apiUrl,
      timeoutMs: configService.get<number>("OPENROUTER_TIMEOUT_MS"),
      defaultTimeoutMs: AI_PROVIDER_DEFAULTS.openRouter.timeoutMs,
      defaultHeaders: {
        "HTTP-Referer": configService.get<string>("API_BASE_URL") ?? "",
        "X-Title": "Movie Tracker",
      },
    })
  }

  protected override getExtraBody(args: AiProviderGenerationArgs): Record<string, unknown> {
    return {
      provider: {
        require_parameters: true,
      },
      reasoning: args.disableReasoning ? { enabled: false } : undefined,
    }
  }
}
