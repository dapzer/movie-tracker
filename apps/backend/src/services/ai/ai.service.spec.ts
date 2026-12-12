/* eslint-disable test/no-import-node-test -- Uses the existing Node/ts-node tooling without adding a test framework. */
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ConfigService } from "@nestjs/config"
import { z } from "zod"
import { AiService } from "@/services/ai/ai.service"
import {
  AiProviderGenerationArgs,
  AiProviderInterface,
} from "@/services/ai/aiProvider.interface"
import { AiProviderConfigurationError, AiProviderInvalidResponseError } from "@/shared/errors/ai"

const responseSchema = z.object({
  result: z.string(),
})

const generationArgs = {
  systemPrompt: "System prompt",
  userPrompt: "User prompt",
  schemaName: "structured_response",
  schema: responseSchema,
}

function createConfig(provider?: string) {
  return { get: (key: string) => key === "AI_PROVIDER" ? provider : undefined } as ConfigService
}

describe("AiService", () => {
  it("delegates structured generation to the configured provider, converts schema, and validates output", async () => {
    let receivedArgs: AiProviderGenerationArgs | undefined
    const provider: AiProviderInterface = {
      name: "opencode-go",
      generateStructured: async (args) => {
        receivedArgs = args
        return { result: "ok" }
      },
    }
    const service = new AiService([provider], createConfig("opencode-go"))

    const result = await service.generateStructured(generationArgs)

    assert.deepEqual(result, { result: "ok" })
    assert.equal(receivedArgs?.schemaName, "structured_response")
    assert.equal(receivedArgs?.schema.type, "object")
  })

  it("uses OpenCode Go when no provider is configured", async () => {
    const provider: AiProviderInterface = {
      name: "opencode-go",
      generateStructured: async () => ({ result: "ok" }),
    }
    const service = new AiService([provider], createConfig(undefined))

    const result = await service.generateStructured(generationArgs)

    assert.deepEqual(result, { result: "ok" })
  })

  it("supports overriding provider per request", async () => {
    const opencodeProvider: AiProviderInterface = {
      name: "opencode-go",
      generateStructured: async () => ({ result: "opencode" }),
    }
    const openRouterProvider: AiProviderInterface = {
      name: "openrouter",
      generateStructured: async () => ({ result: "openrouter" }),
    }
    const service = new AiService([opencodeProvider, openRouterProvider], createConfig("opencode-go"))

    const result = await service.generateStructured({ ...generationArgs, provider: "openrouter" })

    assert.deepEqual(result, { result: "openrouter" })
  })

  it("throws AiProviderInvalidResponseError when provider output fails Zod validation", async () => {
    const provider: AiProviderInterface = {
      name: "opencode-go",
      generateStructured: async () => ({ wrongField: 123 }),
    }
    const service = new AiService([provider], createConfig("opencode-go"))

    await assert.rejects(
      service.generateStructured(generationArgs),
      (error: unknown) => {
        assert.ok(error instanceof AiProviderInvalidResponseError)
        assert.equal(error.details?.provider, "opencode-go")
        assert.equal(error.details?.schemaName, "structured_response")
        return true
      },
    )
  })

  it("rejects a provider that is not registered on init and on generate", async () => {
    const provider: AiProviderInterface = {
      name: "opencode-go",
      generateStructured: async () => ({ result: "ok" }),
    }
    const service = new AiService([provider], createConfig("another-provider"))

    assert.throws(() => service.onModuleInit(), AiProviderConfigurationError)
    await assert.rejects(service.generateStructured(generationArgs), AiProviderConfigurationError)
  })
})
