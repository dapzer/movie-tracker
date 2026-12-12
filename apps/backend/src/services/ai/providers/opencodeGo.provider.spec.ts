/* eslint-disable test/no-import-node-test -- Uses the existing Node/ts-node tooling without adding a test framework. */
import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"
import { AiProviderEnum, AiUsageEventType, OpenCodeGoModelEnum } from "@movie-tracker/types"
import { ConfigService } from "@nestjs/config"
import { AiProviderGenerationArgs } from "@/services/ai/aiProvider.interface"
import { OpenCodeGoProvider } from "@/services/ai/providers/opencodeGo.provider"
import {
  AiProviderConfigurationError,
  AiProviderEmptyResponseError,
  AiProviderInvalidResponseError,
  AiProviderRequestError,
  AiProviderTokenLimitError,
} from "@/shared/errors/ai"

const originalFetch = globalThis.fetch
const generationArgs: AiProviderGenerationArgs = {
  model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
  systemPrompt: "System prompt",
  userPrompt: "User prompt",
  schemaName: "structured_response",
  schema: { type: "object" },
  cacheKey: "recommendations_test",
}

function createConfig(apiKey = "secret", apiUrl = "https://opencode.ai/inference/go/openai/v1") {
  const values: Record<string, string | number> = {
    OPENCODE_GO_API_KEY: apiKey,
    OPENCODE_GO_API_URL: apiUrl,
    OPENCODE_GO_TIMEOUT_MS: "300000",
  }
  return { get: (key: string) => values[key] } as ConfigService
}

function jsonResponse(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe("OpenCodeGoProvider", () => {
  it("requests DeepSeek structured output with the required Go headers and prefixed cacheKey", async () => {
    let requestUrl = ""
    let requestInit: RequestInit | undefined
    globalThis.fetch = async (input, init) => {
      requestUrl = String(input)
      requestInit = init
      return jsonResponse({
        choices: [{ message: { content: JSON.stringify({ value: "ok" }) } }],
      })
    }
    const provider = new OpenCodeGoProvider(createConfig())

    const result = await provider.generateStructured({ ...generationArgs, disableReasoning: true })

    assert.deepEqual(result, { value: "ok" })
    assert.equal(requestUrl, "https://opencode.ai/inference/go/openai/v1/chat/completions")
    const headers = new Headers(requestInit?.headers)
    assert.equal(headers.get("Authorization"), "Bearer secret")
    assert.equal(headers.get("User-Agent"), "movie-tracker/1.0")
    assert.equal(headers.get("x-opencode-session"), "ses_recommendations_test")
    const requestBody = JSON.parse(String(requestInit?.body))
    assert.equal(requestBody.model, "deepseek-v4.1-flash")
    assert.equal(requestBody.response_format.type, "json_schema")
    assert.equal(requestBody.response_format.json_schema.strict, true)
    assert.equal(requestBody.reasoning_effort, "low")
    assert.equal(requestBody.stream, false)
  })

  it("generates a distinct session header per request when cacheKey is omitted", async () => {
    const sessionHeaders: string[] = []
    globalThis.fetch = async (_input, init) => {
      sessionHeaders.push(new Headers(init?.headers).get("x-opencode-session") ?? "")
      return jsonResponse({
        choices: [{ message: { content: JSON.stringify({ value: "ok" }) } }],
      })
    }
    const provider = new OpenCodeGoProvider(createConfig())
    const argsWithoutCacheKey: AiProviderGenerationArgs = {
      model: generationArgs.model,
      systemPrompt: generationArgs.systemPrompt,
      userPrompt: generationArgs.userPrompt,
      schemaName: generationArgs.schemaName,
      schema: generationArgs.schema,
    }

    await provider.generateStructured(argsWithoutCacheKey)
    await provider.generateStructured(argsWithoutCacheKey)

    assert.equal(sessionHeaders.length, 2)
    assert.match(sessionHeaders[0], /^ses_/)
    assert.match(sessionHeaders[1], /^ses_/)
    assert.notEqual(sessionHeaders[0], sessionHeaders[1])
  })

  it("accepts a configured URL that already includes the chat completions endpoint", async () => {
    let requestUrl = ""
    globalThis.fetch = async (input) => {
      requestUrl = String(input)
      return jsonResponse({
        choices: [{ message: { content: JSON.stringify({ value: "ok" }) } }],
      })
    }
    const provider = new OpenCodeGoProvider(createConfig(
      "secret",
      "https://opencode.ai/inference/go/openai/v1/chat/completions/",
    ))

    await provider.generateStructured(generationArgs)

    assert.equal(requestUrl, "https://opencode.ai/inference/go/openai/v1/chat/completions")
  })

  it("fails locally when the API key is missing", async () => {
    const provider = new OpenCodeGoProvider(createConfig(""))

    await assert.rejects(provider.generateStructured(generationArgs), AiProviderConfigurationError)
  })

  it("rejects malformed model JSON as an invalid response", async () => {
    globalThis.fetch = async () => jsonResponse({
      choices: [{ message: { content: "not-json" } }],
    })
    const provider = new OpenCodeGoProvider(createConfig())

    await assert.rejects(provider.generateStructured(generationArgs), AiProviderInvalidResponseError)
  })

  it("throws a dedicated empty response error when content is missing", async () => {
    globalThis.fetch = async () => jsonResponse({
      choices: [{ finish_reason: "stop", message: { content: "" } }],
    })
    const provider = new OpenCodeGoProvider(createConfig())

    await assert.rejects(provider.generateStructured(generationArgs), AiProviderEmptyResponseError)
  })

  it("reports when the output budget is exhausted before content is returned", async () => {
    globalThis.fetch = async () => jsonResponse({
      choices: [{ finish_reason: "length", message: { content: "" } }],
    })
    const provider = new OpenCodeGoProvider(createConfig())

    await assert.rejects(
      provider.generateStructured(generationArgs),
      (error: unknown) => {
        assert.ok(error instanceof AiProviderTokenLimitError)
        assert.equal(error.details?.finishReason, "length")
        assert.match(error.message, /token budget/)
        return true
      },
    )
  })

  it("reports truncated JSON as a token-limit error", async () => {
    globalThis.fetch = async () => jsonResponse({
      choices: [{ finish_reason: "length", message: { content: "{\"summary\":\"unfinished" } }],
    })
    const provider = new OpenCodeGoProvider(createConfig())

    await assert.rejects(provider.generateStructured(generationArgs), AiProviderTokenLimitError)
  })

  it("passes retryCount to the HTTP client for retryable upstream responses", async () => {
    let requestsCount = 0
    globalThis.fetch = async () => {
      requestsCount++
      if (requestsCount === 1) {
        return jsonResponse({ message: "Temporarily unavailable" }, 503)
      }
      return jsonResponse({
        choices: [{ message: { content: JSON.stringify({ value: "ok" }) } }],
      })
    }
    const provider = new OpenCodeGoProvider(createConfig())

    const result = await provider.generateStructured({ ...generationArgs, retryCount: 1 })

    assert.deepEqual(result, { value: "ok" })
    assert.equal(requestsCount, 2)
  })

  it("falls back to JSON object output with a fresh AbortSignal when JSON Schema is unavailable", async () => {
    const requestBodies: Array<Record<string, any>> = []
    const signals: Array<AbortSignal | null | undefined> = []
    globalThis.fetch = async (_input, init) => {
      requestBodies.push(JSON.parse(String(init?.body)))
      signals.push(init?.signal)
      if (requestBodies.length === 1) {
        return jsonResponse({
          error: { message: "Upstream request failed: [invalid_request_error] This response_format type is unavailable now" },
        }, 400)
      }
      return jsonResponse({
        choices: [{ message: { content: JSON.stringify({ value: "ok" }) } }],
      })
    }
    const provider = new OpenCodeGoProvider(createConfig())

    const result = await provider.generateStructured(generationArgs)

    assert.deepEqual(result, { value: "ok" })
    assert.equal(requestBodies.length, 2)
    assert.equal(requestBodies[0].response_format.type, "json_schema")
    assert.equal(requestBodies[1].response_format.type, "json_object")
    assert.match(requestBodies[1].messages[0].content, /JSON Schema/)
    assert.match(requestBodies[1].messages[0].content, /"type":"object"/)
    assert.notEqual(signals[0], signals[1])
  })

  it("maps upstream HTTP failures and preserves the nested OpenCode Go message", async () => {
    globalThis.fetch = async () => jsonResponse({
      error: { message: "The model is unavailable" },
    }, 404)
    const provider = new OpenCodeGoProvider(createConfig())

    await assert.rejects(
      provider.generateStructured(generationArgs),
      (error: unknown) => {
        assert.ok(error instanceof AiProviderRequestError)
        assert.equal(error.details?.provider, AiProviderEnum.OPENCODE_GO)
        assert.equal(error.details?.model, OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH)
        assert.equal(error.details?.status, 404)
        assert.equal(error.details?.upstreamMessage, "The model is unavailable")
        return true
      },
    )
  })

  it("reports normalized token usage including prompt_cache_hit_tokens and totalTokens fallback", async () => {
    const usages: AiUsageEventType[] = []
    globalThis.fetch = async () => jsonResponse({
      choices: [{ message: { content: JSON.stringify({ value: "ok" }) } }],
      usage: {
        prompt_tokens: 1200,
        prompt_cache_hit_tokens: 800,
        completion_tokens: 350,
      },
    })
    const provider = new OpenCodeGoProvider(createConfig())

    const result = await provider.generateStructured({
      ...generationArgs,
      onUsage: usage => usages.push(usage),
    })

    assert.deepEqual(result, { value: "ok" })
    assert.deepEqual(usages, [{
      provider: AiProviderEnum.OPENCODE_GO,
      model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
      promptTokens: 1200,
      cachedTokens: 800,
      completionTokens: 350,
      totalTokens: 1550,
    }])
  })

  it("still reports token usage when content extraction fails due to token limit or invalid JSON", async () => {
    const usages: AiUsageEventType[] = []
    globalThis.fetch = async () => jsonResponse({
      choices: [{ finish_reason: "length", message: { content: "{\"partial\":" } }],
      usage: {
        prompt_tokens: 500,
        completion_tokens: 1000,
        total_tokens: 1500,
      },
    })
    const provider = new OpenCodeGoProvider(createConfig())

    await assert.rejects(
      provider.generateStructured({
        ...generationArgs,
        onUsage: usage => usages.push(usage),
      }),
      AiProviderTokenLimitError,
    )

    assert.deepEqual(usages, [{
      provider: AiProviderEnum.OPENCODE_GO,
      model: OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH,
      promptTokens: 500,
      cachedTokens: 0,
      completionTokens: 1000,
      totalTokens: 1500,
    }] as AiUsageEventType[])

    globalThis.fetch = async () => jsonResponse({
      choices: [{ message: { content: "not-json" } }],
      usage: {
        prompt_tokens: 200,
        completion_tokens: 40,
        total_tokens: 240,
      },
    })

    await assert.rejects(
      provider.generateStructured({
        ...generationArgs,
        onUsage: usage => usages.push(usage),
      }),
      AiProviderInvalidResponseError,
    )

    assert.equal(usages.length, 2)
    assert.equal(usages[1]?.totalTokens, 240)
  })

  it("does not invoke onUsage when response has no usage or fails at HTTP level", async () => {
    const usages: AiUsageEventType[] = []
    globalThis.fetch = async () => jsonResponse({
      choices: [{ message: { content: JSON.stringify({ value: "ok" }) } }],
    })
    const provider = new OpenCodeGoProvider(createConfig())

    await provider.generateStructured({
      ...generationArgs,
      onUsage: usage => usages.push(usage),
    })

    globalThis.fetch = async () => jsonResponse({ error: { message: "Server error" } }, 500)
    await assert.rejects(
      provider.generateStructured({
        ...generationArgs,
        onUsage: usage => usages.push(usage),
      }),
      AiProviderRequestError,
    )

    assert.deepEqual(usages, [])
  })
})
