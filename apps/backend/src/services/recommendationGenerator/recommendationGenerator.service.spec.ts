/* eslint-disable test/no-import-node-test -- Uses the existing Node/ts-node tooling without adding a test framework. */
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  AiProviderEnum,
  AiUsageEventType,
  MediaTypeEnum,
  OpenCodeGoModelEnum,
  RecommendationInputItemType,
  RecommendationItemType,
} from "@movie-tracker/types"
import { z } from "zod"
import { AiService } from "@/services/ai/ai.service"
import { AiStructuredGenerationArgs } from "@/services/ai/aiProvider.interface"
import {
  DIRECT_PROMPT_MAX_TOKENS,
  RecommendationGeneratorService,
} from "@/services/recommendationGenerator/recommendationGenerator.service"
import { AiProviderInvalidResponseError, AiProviderTokenLimitError } from "@/shared/errors/ai"
import {
  RecommendationEmptyItemsError,
  RecommendationGenerationError,
  RecommendationInvalidCountError,
} from "@/shared/errors/recommendation"

const sourceItems: RecommendationInputItemType[] = [
  {
    title: "Fight Club",
    originalTitle: "Fight Club",
    releaseYear: 1999,
    mediaType: MediaTypeEnum.MOVIE,
    rating: 9,
    review: "Great atmosphere | memorable ending.",
    note: "I want something unconventional.",
  },
  {
    title: "Amélie",
    originalTitle: "Le Fabuleux Destin d'Amélie Poulain",
    releaseYear: 2001,
    mediaType: MediaTypeEnum.MOVIE,
    rating: 8,
  },
]

function recommendation(overrides: Partial<RecommendationItemType> = {}): RecommendationItemType {
  return {
    mediaType: MediaTypeEnum.MOVIE,
    title: "Oldboy",
    releaseYear: 2003,
    reason: "Matches your taste for dark, twist-heavy psychological stories.",
    ...overrides,
  }
}

function createAiService(
  responses: Array<unknown | Error>,
  calls: Array<AiStructuredGenerationArgs> = [],
  summaryResponses: Array<unknown | Error> = [],
) {
  let summaryIndex = 0
  let generationIndex = 0

  return {
    generateStructured: async <TSchema extends z.ZodType>(args: AiStructuredGenerationArgs<TSchema>) => {
      calls.push(args as AiStructuredGenerationArgs)
      const isSummary = args.schemaName === "media_taste_summary"
      const next = isSummary
        ? (summaryResponses[summaryIndex++] ?? { summary: "Test taste profile covering every source item." })
        : responses[generationIndex++]

      if (next instanceof Error) {
        throw next
      }

      const parsed = args.schema.safeParse(next)
      if (!parsed.success) {
        throw new AiProviderInvalidResponseError({ cause: parsed.error })
      }

      return parsed.data
    },
  } as unknown as AiService
}

function createOversizedItems(itemCount = 12): RecommendationInputItemType[] {
  const longReview = "Detailed critique of pacing, cinematography, and themes. ".repeat(160)
  return Array.from({ length: itemCount }, (_, index) => ({
    title: `Verbose Movie ${index}`,
    releaseYear: 2000 + index,
    mediaType: MediaTypeEnum.MOVIE,
    rating: 9,
    review: longReview,
  }))
}

describe("RecommendationGeneratorService", () => {
  it("uses compact single-phase direct generation with static prefix before dynamic instructions", async () => {
    const calls: AiStructuredGenerationArgs[] = []
    const expected = [
      recommendation(),
      recommendation({
        mediaType: MediaTypeEnum.TV,
        title: "Dark",
        releaseYear: 2017,
        reason: "Complex mystery with an atmospheric tone.",
      }),
    ]
    const previousRecommendations = [
      recommendation({ title: "Se7en", releaseYear: 1995 }),
    ]
    const service = new RecommendationGeneratorService(createAiService([{ recommendations: expected }], calls))

    const result = await service.generate({
      items: sourceItems,
      count: 2,
      previousRecommendations,
      cacheKey: "session-cache-key",
    })

    assert.deepEqual(result, expected)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].provider, AiProviderEnum.OPENCODE_GO)
    assert.equal(calls[0].model, OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH)
    assert.equal(calls[0].schemaName, "media_recommendations")
    assert.equal(calls[0].cacheKey, "session-cache-key")
    assert.equal(calls[0].disableReasoning, true)
    assert.equal(calls[0].retryCount, 1)

    const prompt = calls[0].userPrompt
    assert.match(prompt, /type\|title\|orig\|year\|rating\|review\|note/)
    assert.match(prompt, /movie\|Fight Club\|\|1999\|9\|Great atmosphere \/ memorable ending\.\|I want something unconventional\./)
    assert.match(prompt, /movie\|Amélie\|Le Fabuleux Destin d'Amélie Poulain\|2001\|8\|\|/)
    assert.match(prompt, /movie\|Se7en\|1995/)

    const sourceListIndex = prompt.indexOf("movie|Fight Club")
    const dynamicSeparatorIndex = prompt.indexOf("\n---\n")
    const countInstructionIndex = prompt.indexOf("Generate exactly 5 new recommendations")
    assert.ok(sourceListIndex > 0 && sourceListIndex < dynamicSeparatorIndex)
    assert.ok(dynamicSeparatorIndex < countInstructionIndex)

    const jsonSchema = z.toJSONSchema(calls[0].schema) as unknown as {
      properties: {
        recommendations: {
          minItems: number
          maxItems: number
          items: { properties: { mediaType: { enum: string[] } } }
        }
      }
    }
    assert.equal(jsonSchema.properties.recommendations.minItems, 1)
    assert.equal(jsonSchema.properties.recommendations.maxItems, 5)
    assert.deepEqual(jsonSchema.properties.recommendations.items.properties.mediaType.enum, ["movie", "tv"])
  })

  it("rejects empty items or non-positive count", async () => {
    const service = new RecommendationGeneratorService(createAiService([]))

    await assert.rejects(service.generate({ items: [], count: 5 }), RecommendationEmptyItemsError)
    await assert.rejects(
      service.generate({ items: sourceItems, count: 0 }),
      (error: unknown) => error instanceof RecommendationInvalidCountError && error.count === 0,
    )
  })

  it("supports requesting 24 recommendations with bounded overfetch", async () => {
    const calls: AiStructuredGenerationArgs[] = []
    const expected = Array.from({ length: 24 }, (_, index) => recommendation({
      title: `Recommendation ${index + 1}`,
      releaseYear: 2000 + index,
    }))
    const service = new RecommendationGeneratorService(createAiService([{ recommendations: expected }], calls))

    const result = await service.generate({ items: sourceItems, count: 24 })

    assert.equal(result.length, 24)
    assert.deepEqual(result, expected)
    assert.match(calls[0].userPrompt, /Generate exactly 32 new recommendations/)
  })

  it("filters source items by title, originalTitle, diacritics, and punctuation", async () => {
    const valid = [
      recommendation({ title: "Parasite", releaseYear: 2019 }),
      recommendation({ title: "Dark", releaseYear: 2017, mediaType: MediaTypeEnum.TV }),
    ]
    const service = new RecommendationGeneratorService(createAiService([{
      recommendations: [
        recommendation({ title: "Fight:  Club", releaseYear: 1999 }),
        recommendation({ title: "Amelie", releaseYear: 2001 }),
        recommendation({ title: "Le Fabuleux Destin d'Amelie Poulain", releaseYear: 2001 }),
        ...valid,
      ],
    }]))

    const result = await service.generate({ items: sourceItems, count: 2 })

    assert.deepEqual(result, valid)
  })

  it("allows the same title and year for different media types", async () => {
    const expected = [
      recommendation({ title: "The Office", releaseYear: 2005, mediaType: MediaTypeEnum.MOVIE }),
      recommendation({ title: "The Office", releaseYear: 2005, mediaType: MediaTypeEnum.TV }),
    ]
    const service = new RecommendationGeneratorService(createAiService([{ recommendations: expected }]))

    const result = await service.generate({ items: sourceItems, count: 2 })

    assert.deepEqual(result, expected)
  })

  it("handles 205 standard items in a single direct request without chunked summarization", async () => {
    const items: RecommendationInputItemType[] = Array.from({ length: 205 }, (_, index) => ({
      title: `Item ${index}`,
      releaseYear: 2000,
      mediaType: MediaTypeEnum.MOVIE,
      ...(index === 204 ? { rating: 10 } : {}),
    }))
    const calls: AiStructuredGenerationArgs[] = []
    const expected = recommendation({ title: "New recommendation" })
    const service = new RecommendationGeneratorService(createAiService([{ recommendations: [expected] }], calls))

    const result = await service.generate({ items, count: 1 })

    assert.deepEqual(result, [expected])
    assert.equal(calls.length, 1)
    assert.equal(calls[0].provider, AiProviderEnum.OPENCODE_GO)
    assert.equal(calls[0].model, OpenCodeGoModelEnum.DEEPSEEK_V4_1_FLASH)
    assert.equal(calls[0].schemaName, "media_recommendations")
    assert.match(calls[0].userPrompt, /movie\|Item 204\|\|2000\|10\|\|/)
  })

  it("falls back to token-budget chunked taste summarization when serialized items exceed DIRECT_PROMPT_MAX_TOKENS", async () => {
    const oversizedItems = createOversizedItems(12)
    assert.ok(oversizedItems.map(item => item.review ?? "").join("").length / 3.5 > DIRECT_PROMPT_MAX_TOKENS)

    const calls: AiStructuredGenerationArgs[] = []
    const expected = recommendation({ title: "New recommendation" })
    const service = new RecommendationGeneratorService(createAiService([{ recommendations: [expected] }], calls))

    const result = await service.generate({ items: oversizedItems, count: 1 })

    assert.deepEqual(result, [expected])
    const summaryCalls = calls.filter(call => call.schemaName === "media_taste_summary")
    const generationCalls = calls.filter(call => call.schemaName === "media_recommendations")
    assert.ok(summaryCalls.length >= 2)
    assert.equal(generationCalls.length, 1)
    assert.equal(summaryCalls[0].cacheKey, generationCalls[0].cacheKey)
    for (const item of oversizedItems) {
      assert.ok(summaryCalls.some(call => call.userPrompt.includes(`movie|${item.title}|`)))
    }
  })

  it("retries chunk summarization with doubled maxTokens on token limit error", async () => {
    const oversizedItems = createOversizedItems(12)
    const calls: AiStructuredGenerationArgs[] = []
    const expected = [recommendation()]
    const service = new RecommendationGeneratorService(
      createAiService([{ recommendations: expected }], calls, [
        new AiProviderTokenLimitError(),
        { summary: "Concise profile." },
      ]),
    )

    const result = await service.generate({ items: oversizedItems, count: 1 })

    assert.deepEqual(result, expected)
    const summaryCalls = calls.filter(call => call.schemaName === "media_taste_summary")
    assert.ok(summaryCalls.some(call => call.maxTokens === 8000 && /token budget/.test(call.userPrompt)))
  })

  it("doubles maxTokens on token limit error and preserves AiProviderTokenLimitError when retries are exhausted", async () => {
    const calls: AiStructuredGenerationArgs[] = []
    const service = new RecommendationGeneratorService(createAiService([
      new AiProviderTokenLimitError(),
      new AiProviderTokenLimitError(),
      new AiProviderTokenLimitError(),
      new AiProviderTokenLimitError(),
      new AiProviderTokenLimitError(),
    ], calls))

    await assert.rejects(
      service.generate({ items: sourceItems, count: 2 }),
      AiProviderTokenLimitError,
    )
    assert.equal(calls.length, 5)
    assert.ok((calls[1].maxTokens ?? 0) > (calls[0].maxTokens ?? 0))
  })

  it("keeps an identical static prefix across top-up attempts and excludes rejected candidates", async () => {
    const calls: AiStructuredGenerationArgs[] = []
    const first = recommendation({ title: "First", releaseYear: 2001 })
    const missingInTmdb = recommendation({ title: "Hallucinated Movie", releaseYear: 2025 })
    const backup = recommendation({ title: "Backup", releaseYear: 2002 })
    const topUp = recommendation({ title: "TopUp", releaseYear: 2003 })
    const service = new RecommendationGeneratorService(createAiService([
      { recommendations: [first, missingInTmdb, backup] },
      { recommendations: [topUp] },
    ], calls))

    const result = await service.generate({
      items: sourceItems,
      count: 3,
      acceptCandidates: async ({ candidates, neededCount }) => {
        const accepted = candidates.filter(item => item.title !== "Hallucinated Movie").slice(0, neededCount)
        const rejected = candidates.filter(item => item.title === "Hallucinated Movie")
        return { accepted, rejected }
      },
    })

    assert.deepEqual(result, [first, backup, topUp])
    assert.equal(calls.length, 2)
    assert.equal(
      calls[0].userPrompt.split("\n---\n")[0],
      calls[1].userPrompt.split("\n---\n")[0],
    )
    assert.match(calls[1].userPrompt, /movie\|Hallucinated Movie\|2025/)
    assert.match(calls[1].userPrompt, /movie\|First\|2001/)
    assert.match(calls[1].userPrompt, /movie\|Backup\|2002/)
  })

  it("deduplicates excluded recommendations across repeated top-up attempts", async () => {
    const calls: AiStructuredGenerationArgs[] = []
    const dup = recommendation({ title: "Duplicate", releaseYear: 2000 })
    const valid = recommendation({ title: "Fresh", releaseYear: 2020 })
    const service = new RecommendationGeneratorService(createAiService([
      { recommendations: [dup] },
      { recommendations: [dup] },
      { recommendations: [valid] },
    ], calls))

    const result = await service.generate({
      items: sourceItems,
      count: 1,
      previousRecommendations: [dup],
    })

    assert.deepEqual(result, [valid])
    const excludedBlock = calls[2].userPrompt.split("Previous recommendations to exclude (type|title|year):\n")[1]
    const excludedLines = excludedBlock.split("\n").filter(Boolean)
    assert.equal(excludedLines.filter(line => line === "movie|Duplicate|2000").length, 1)
  })

  it("throws RecommendationGenerationError after exhausting top-up attempts", async () => {
    const service = new RecommendationGeneratorService(createAiService(
      Array.from({ length: 5 }, () => ({ recommendations: [recommendation()] })),
    ))

    await assert.rejects(
      service.generate({ items: sourceItems, count: 1, previousRecommendations: [recommendation()] }),
      RecommendationGenerationError,
    )
  })

  it("forwards onUsage across chunk summaries, retries, and candidate batches", async () => {
    const calls: AiStructuredGenerationArgs[] = []
    const usages: AiUsageEventType[] = []
    let callCounter = 0

    const aiService = {
      generateStructured: async <TSchema extends z.ZodType>(args: AiStructuredGenerationArgs<TSchema>) => {
        calls.push(args as AiStructuredGenerationArgs)
        callCounter++
        args.onUsage?.({
          provider: args.provider,
          model: args.model,
          promptTokens: 100 * callCounter,
          cachedTokens: 20 * callCounter,
          completionTokens: 50 * callCounter,
          totalTokens: 150 * callCounter,
        })

        if (args.schemaName === "media_taste_summary") {
          return { summary: "Taste summary" } as z.infer<TSchema>
        }

        if (calls.filter(c => c.schemaName === "media_recommendations").length === 1) {
          throw new AiProviderTokenLimitError()
        }

        return { recommendations: [recommendation()] } as z.infer<TSchema>
      },
    } as unknown as AiService

    const service = new RecommendationGeneratorService(aiService)
    const result = await service.generate({
      items: createOversizedItems(12),
      count: 1,
      onUsage: usage => usages.push(usage),
    })

    assert.equal(result.length, 1)
    assert.equal(usages.length, calls.length)
    assert.ok(calls.some(call => call.schemaName === "media_taste_summary"))
    assert.equal(calls.filter(call => call.schemaName === "media_recommendations").length, 2)
  })
})
