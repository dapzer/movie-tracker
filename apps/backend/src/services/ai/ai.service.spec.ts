/* eslint-disable test/no-import-node-test -- Uses the existing Node/ts-node tooling without adding a test framework. */
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { AiProviderEnum, AiUsageEventType, OpenCodeGoModelEnum, OpenRouterModelEnum } from "@movie-tracker/types"
import { z } from "zod"
import { AiService } from "@/services/ai/ai.service"
import {
  AiProviderGenerationArgs,
  AiProviderInterface,
  AiStructuredGenerationArgs,
} from "@/services/ai/aiProvider.interface"
import { AiProviderConfigurationError, AiProviderInvalidResponseError } from "@/shared/errors/ai"

const responseSchema = z.object({
  result: z.string(),
})

const generationArgs: AiStructuredGenerationArgs<typeof responseSchema> = {
  provider: AiProviderEnum.OPENCODE_GO,
  model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
  systemPrompt: "System prompt",
  userPrompt: "User prompt",
  schemaName: "structured_response",
  schema: responseSchema,
}

describe("AiService", () => {
  it("delegates structured generation to the requested provider and model, converts schema, and validates output", async () => {
    let receivedArgs: AiProviderGenerationArgs | undefined
    const provider: AiProviderInterface = {
      name: AiProviderEnum.OPENCODE_GO,
      generateStructured: async (args) => {
        receivedArgs = args
        return { result: "ok" }
      },
    }
    const service = new AiService([provider])

    const result = await service.generateStructured(generationArgs)

    assert.deepEqual(result, { result: "ok" })
    assert.equal(receivedArgs?.model, OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH)
    assert.equal(receivedArgs?.schemaName, "structured_response")
    assert.equal(receivedArgs?.schema.type, "object")
  })

  it("routes requests to the provider specified per call", async () => {
    let receivedModel: string | undefined
    const opencodeProvider: AiProviderInterface = {
      name: AiProviderEnum.OPENCODE_GO,
      generateStructured: async () => ({ result: "opencode" }),
    }
    const openRouterProvider: AiProviderInterface = {
      name: AiProviderEnum.OPENROUTER,
      generateStructured: async (args) => {
        receivedModel = args.model
        return { result: "openrouter" }
      },
    }
    const service = new AiService([opencodeProvider, openRouterProvider])

    const result = await service.generateStructured({
      ...generationArgs,
      provider: AiProviderEnum.OPENROUTER,
      model: OpenRouterModelEnum.GPT_4O_MINI,
    })

    assert.deepEqual(result, { result: "openrouter" })
    assert.equal(receivedModel, OpenRouterModelEnum.GPT_4O_MINI)
  })

  it("throws AiProviderInvalidResponseError when provider output fails Zod validation", async () => {
    const provider: AiProviderInterface = {
      name: AiProviderEnum.OPENCODE_GO,
      generateStructured: async () => ({ wrongField: 123 }),
    }
    const service = new AiService([provider])

    await assert.rejects(
      service.generateStructured(generationArgs),
      (error: unknown) => {
        assert.ok(error instanceof AiProviderInvalidResponseError)
        assert.equal(error.details?.provider, AiProviderEnum.OPENCODE_GO)
        assert.equal(error.details?.model, OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH)
        assert.equal(error.details?.schemaName, "structured_response")
        return true
      },
    )
  })

  it("rejects a provider that is not registered", async () => {
    const provider: AiProviderInterface = {
      name: AiProviderEnum.OPENCODE_GO,
      generateStructured: async () => ({ result: "ok" }),
    }
    const service = new AiService([provider])

    await assert.rejects(
      service.generateStructured({
        ...generationArgs,
        provider: AiProviderEnum.OPENROUTER,
        model: OpenRouterModelEnum.GPT_4O_MINI,
      }),
      AiProviderConfigurationError,
    )
  })

  it("forwards onUsage to provider and keeps reported usage even when Zod schema validation fails", async () => {
    const usages: AiUsageEventType[] = []
    const usageEvent: AiUsageEventType = {
      provider: AiProviderEnum.OPENCODE_GO,
      model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
      promptTokens: 300,
      cachedTokens: 100,
      completionTokens: 50,
      totalTokens: 350,
    }
    const provider: AiProviderInterface = {
      name: AiProviderEnum.OPENCODE_GO,
      generateStructured: async (args) => {
        args.onUsage?.(usageEvent)
        return { wrongField: 123 }
      },
    }
    const service = new AiService([provider])

    await assert.rejects(
      service.generateStructured({
        ...generationArgs,
        onUsage: usage => usages.push(usage),
      }),
      AiProviderInvalidResponseError,
    )

    assert.deepEqual(usages, [usageEvent])
  })
})
