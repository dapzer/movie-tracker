import { Controller, Get, Param, Post, UseGuards } from "@nestjs/common"
import { AuthGuard } from "@/services/auth/guards/auth.guard"
import { RecommendationSessionParamsDto } from "@/services/recommendations/dto/recommendation.dto"
import { RecommendationsService } from "@/services/recommendations/recommendations.service"
import { UserDto } from "@/services/users/dto/user.dto"
import { User } from "@/services/users/user.decorator"
import {
  CreateRecommendationSessionDocs,
  GetRecommendationSessionDocs,
  RecommendationsControllerDocs,
} from "./recommendations.controller.docs"

@Controller("recommendations")
@RecommendationsControllerDocs()
export class RecommendationsController {
  constructor(private readonly recommendationsService: RecommendationsService) {}

  @Post("sessions")
  @CreateRecommendationSessionDocs()
  @UseGuards(AuthGuard)
  async createRecommendationSession(
    @User() user: UserDto,
  ) {
    return this.recommendationsService.createSession({
      userId: user.id,
    })
  }

  @Get("sessions/:sessionId")
  @GetRecommendationSessionDocs()
  @UseGuards(AuthGuard)
  async getRecommendationSession(
    @Param() params: RecommendationSessionParamsDto,
    @User() user: UserDto,
  ) {
    return this.recommendationsService.getSessionRecommendations({
      sessionId: params.sessionId,
      userId: user.id,
    })
  }
}
