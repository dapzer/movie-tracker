import {
  BadArgumentsError,
  ConflictError,
  ExternalServiceError,
  NotFoundError,
  TooManyRequestsError,
} from "@/shared/errors/core"
import { CustomErrorOptions } from "@/shared/errors/customError"

export class RecommendationEmptyItemsError extends BadArgumentsError {
  constructor(args: CustomErrorOptions = {}) {
    super(args.message ?? "Cannot generate recommendations for an empty item list.", {
      cause: args.cause,
      details: args.details,
    })
  }
}

export class RecommendationInvalidCountError extends BadArgumentsError {
  readonly count: number

  constructor(args: { count: number } & CustomErrorOptions) {
    super(args.message ?? "Recommendation count must be a positive integer.", {
      cause: args.cause,
      details: args.details,
    })
    this.count = args.count
  }
}

export class RecommendationSessionNotFoundError extends NotFoundError {
  readonly sessionId: string

  constructor(args: { sessionId: string } & CustomErrorOptions) {
    super(args.message ?? `Recommendation session with id '${args.sessionId}' doesn't exist.`, {
      cause: args.cause,
      details: args.details,
    })
    this.sessionId = args.sessionId
  }
}

export class RecommendationSessionBusyError extends ConflictError {
  readonly sessionId: string

  constructor(args: { sessionId: string } & CustomErrorOptions) {
    super(args.message ?? `Recommendation session '${args.sessionId}' is already being refreshed.`, {
      cause: args.cause,
      details: args.details,
    })
    this.sessionId = args.sessionId
  }
}

export class RecommendationGenerationError extends ExternalServiceError {
  constructor(args: CustomErrorOptions = {}) {
    super(args.message ?? "Could not generate enough distinct recommendations.", {
      cause: args.cause,
      details: args.details,
    })
  }
}

export class RecommendationRateLimitExceededError extends TooManyRequestsError {
  readonly userId: string
  readonly scope: string
  readonly limit: number
  readonly resetAt: string

  constructor(args: {
    userId: string
    scope: string
    limit: number
    resetAt: string
  } & CustomErrorOptions) {
    super(args.message ?? "Recommendation rate limit exceeded.", {
      cause: args.cause,
      details: {
        scope: args.scope,
        limit: args.limit,
        resetAt: args.resetAt,
        ...args.details,
      },
    })
    this.userId = args.userId
    this.scope = args.scope
    this.limit = args.limit
    this.resetAt = args.resetAt
  }
}
