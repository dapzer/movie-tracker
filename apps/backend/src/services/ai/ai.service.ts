import { AiProviderEnum } from "@movie-tracker/types"
import { Inject, Injectable, Logger } from "@nestjs/common"
import { z } from "zod"
import {
  AiProviderInterface,
  AiProvidersSymbol,
  AiStructuredGenerationArgs,
} from "@/services/ai/aiProvider.interface"
import { AiProviderConfigurationError, AiProviderInvalidResponseError } from "@/shared/errors/ai"

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name)
  private readonly providersMap: ReadonlyMap<AiProviderEnum, AiProviderInterface>

  constructor(
    @Inject(AiProvidersSymbol)
    providers: AiProviderInterface[],
  ) {
    this.providersMap = new Map(providers.map(provider => [provider.name, provider]))
  }

  private resolveProvider(providerName: AiProviderEnum): AiProviderInterface {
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
      model: args.model,
      systemPrompt: args.systemPrompt,
      userPrompt: args.userPrompt,
      schemaName: args.schemaName,
      schema: z.toJSONSchema(args.schema),
      cacheKey: args.cacheKey,
      temperature: args.temperature,
      maxTokens: args.maxTokens,
      disableReasoning: args.disableReasoning,
      retryCount: args.retryCount,
      onUsage: args.onUsage,
    })

    const parsed = args.schema.safeParse(rawResponse)
    if (!parsed.success) {
      this.logger.warn({
        provider: provider.name,
        model: args.model,
        schemaName: args.schemaName,
        issues: parsed.error.issues,
      }, "AI provider structured response failed schema validation")

      throw new AiProviderInvalidResponseError({
        cause: parsed.error,
        details: {
          provider: provider.name,
          model: args.model,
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
