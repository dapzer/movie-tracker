import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from "@nestjs/common"
import { AuthGuard } from "@/services/auth/guards/auth.guard"
import { GenerateRecommendationsDto } from "@/services/recommendations/dto/generateRecommendations.dto"
import { RecommendationSessionParamsDto } from "@/services/recommendations/dto/recommendation.dto"
import { RecommendationsService } from "@/services/recommendations/recommendations.service"
import { UserDto } from "@/services/users/dto/user.dto"
import { User } from "@/services/users/user.decorator"
import {
  CreateRecommendationsDocs,
  CreateRecommendationSessionDocs,
  GetRecommendationSessionDocs,
  RecommendationsControllerDocs,
  RefreshRecommendationsDocs,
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

  @Post()
  @CreateRecommendationsDocs()
  @UseGuards(AuthGuard)
  async createRecommendations(
    @Body() body: GenerateRecommendationsDto,
    @User() user: UserDto,
  ) {
    return this.recommendationsService.create({
      userId: user.id,
      items: body.items,
      count: body.count,
    })
  }

  @Post(":sessionId/refresh")
  @HttpCode(HttpStatus.OK)
  @RefreshRecommendationsDocs()
  @UseGuards(AuthGuard)
  async refreshRecommendations(
    @Param() params: RecommendationSessionParamsDto,
    @Body() body: GenerateRecommendationsDto,
    @User() user: UserDto,
  ) {
    return this.recommendationsService.refresh({
      sessionId: params.sessionId,
      userId: user.id,
      items: body.items,
      count: body.count,
    })
  }
}
