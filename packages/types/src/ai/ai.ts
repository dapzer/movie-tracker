export enum AiProviderEnum {
  OPENCODE_GO = "opencode-go",
  OPENROUTER = "openrouter",
}

export enum OpenCodeGoModelEnum {
  DEEPSEEK_V4_1_FLASH = "deepseek-v4.1-flash",
}

export enum OpenRouterModelEnum {
  GPT_4O_MINI = "openai/gpt-4o-mini",
}

export interface AiProviderModelMap {
  [AiProviderEnum.OPENCODE_GO]: OpenCodeGoModelEnum
  [AiProviderEnum.OPENROUTER]: OpenRouterModelEnum
}

export type AiModelType = AiProviderModelMap[AiProviderEnum]

export type AiProviderModelConfig = {
  [K in AiProviderEnum]: {
    provider: K
    model: AiProviderModelMap[K]
  }
}[AiProviderEnum]

export interface AiTokenUsageType {
  promptTokens: number
  cachedTokens: number
  completionTokens: number
  totalTokens: number
}

export interface AiUsageEventType extends AiTokenUsageType {
  provider: AiProviderEnum
  model: AiModelType
}
