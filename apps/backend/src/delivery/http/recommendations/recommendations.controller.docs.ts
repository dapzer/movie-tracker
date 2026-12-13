import { applyDecorators } from "@nestjs/common"
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger"
import {
  CreateRecommendationSessionResponseDto,
  RecommendationResponseDto,
} from "@/services/recommendations/dto/recommendation.dto"
import { ErrorResponseDto } from "@/shared/dto/errorResponse.dto"

export function RecommendationsControllerDocs() {
  return applyDecorators(
    ApiTags("Recommendations"),
  )
}

export function CreateRecommendationSessionDocs() {
  return applyDecorators(
    ApiOperation({ summary: "Create an empty recommendation session" }),
    ApiSecurity("cookie"),
    ApiCreatedResponse({ description: "Recommendation session created", type: CreateRecommendationSessionResponseDto }),
    ApiUnauthorizedResponse({ description: "Unauthorized", type: ErrorResponseDto }),
  )
}

export function GetRecommendationSessionDocs() {
  return applyDecorators(
    ApiOperation({ summary: "Get generated recommendations for a session" }),
    ApiSecurity("cookie"),
    ApiOkResponse({ description: "Recommendations previously generated in the session", type: RecommendationResponseDto }),
    ApiBadRequestResponse({ description: "Invalid session id", type: ErrorResponseDto }),
    ApiUnauthorizedResponse({ description: "Unauthorized", type: ErrorResponseDto }),
    ApiNotFoundResponse({ description: "Recommendation session not found", type: ErrorResponseDto }),
  )
}
