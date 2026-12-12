import { Inject, Injectable, Logger, OnModuleInit } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { z } from "zod"
import {
  AiProviderInterface,
  AiProviderName,
  AiProvidersSymbol,
  AiStructuredClientInterface,
  AiStructuredGenerationArgs,
} from "@/services/ai/aiProvider.interface"
import { AiProviderConfigurationError, AiProviderInvalidResponseError } from "@/shared/errors/ai"
import { AI_PROVIDER_DEFAULTS } from "@/shared/schemas/envSchema"

@Injectable()
export class AiService implements AiStructuredClientInterface, OnModuleInit {
  private readonly logger = new Logger(AiService.name)
  private readonly providersMap: ReadonlyMap<string, AiProviderInterface>

  constructor(
    @Inject(AiProvidersSymbol)
    providers: AiProviderInterface[],
    private readonly configService: ConfigService,
  ) {
    this.providersMap = new Map(providers.map(provider => [provider.name, provider]))
  }

  onModuleInit(): void {
    this.resolveProvider()
  }

  private resolveProvider(overrideProvider?: AiProviderName): AiProviderInterface {
    const providerName = overrideProvider
      ?? this.configService.get<string>("AI_PROVIDER")
      ?? AI_PROVIDER_DEFAULTS.provider
    const provider = this.providersMap.get(providerName)

    if (!provider) {
      throw new AiProviderConfigurationError({ message: `AI provider '${providerName}' is not registered.` })
    }

    return provider
  }

  async generateStructured<TSchema extends z.ZodType>(
    args: AiStructuredGenerationArgs<TSchema>,
  ): Promise<z.infer<TSchema>> {
    const provider = this.resolveProvider(args.provider)

    const rawResponse = await provider.generateStructured({
      systemPrompt: args.systemPrompt,
      userPrompt: args.userPrompt,
      schemaName: args.schemaName,
      schema: z.toJSONSchema(args.schema),
      cacheKey: args.cacheKey,
      temperature: args.temperature,
      maxTokens: args.maxTokens,
      disableReasoning: args.disableReasoning,
      retryCount: args.retryCount,
    })

    const parsed = args.schema.safeParse(rawResponse)
    if (!parsed.success) {
      this.logger.warn({
        provider: provider.name,
        schemaName: args.schemaName,
        issues: parsed.error.issues,
      }, "AI provider structured response failed schema validation")

      throw new AiProviderInvalidResponseError({
        cause: parsed.error,
        details: {
          provider: provider.name,
          schemaName: args.schemaName,
          issues: parsed.error.issues.map(issue => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      })
    }

    return parsed.data
  }
}
