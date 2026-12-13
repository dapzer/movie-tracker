import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Res, UseGuards } from "@nestjs/common"
import { isCuid } from "@paralleldrive/cuid2"
import { Response } from "express"
import { AuthGuard } from "@/services/auth/guards/auth.guard"
import { CreateMediaListDto } from "@/services/mediaLists/dto/createMediaList.dto"
import { CreateMediaListCloneDto } from "@/services/mediaLists/dto/createMediaListClone.dto"
import { GenerateMediaListRecommendationsDto } from "@/services/mediaLists/dto/generateMediaListRecommendations.dto"
import { GetAllMediaListsDto } from "@/services/mediaLists/dto/getAllMediaLists.dto"
import { GetMedialListByIdDto } from "@/services/mediaLists/dto/getMedialListById.dto"
import { UpdateMediaListDto } from "@/services/mediaLists/dto/updateMediaList.dto"
import { MediaListsService } from "@/services/mediaLists/mediaLists.service"
import { OptionalUserDto, UserDto } from "@/services/users/dto/user.dto"
import { User } from "@/services/users/user.decorator"
import { UuidDto } from "@/shared/dto/uuid.dto"
import { UnauthorizedError } from "@/shared/errors/core"
import { createResponseAbortController } from "@/shared/utils/requestAbort"
import {
  CreataMediaListLikeDocs,
  CreateMediaListDocs,
  CreateMeidaListCloneDocs,
  DeleteMediaLikeDocs,
  DeleteMediaListDocs,
  GenerateMediaListRecommendationsDocs,
  GetMediaListByIdDocs,
  GetMediaListRecommendationsLimitDocs,
  GetMediaListsDocs,
  MediaListsControllerDocs,
  UpdateMediaListDocs,
} from "./mediaLists.controller.docs"

@MediaListsControllerDocs()
@Controller("media-lists")
export class MediaListsController {
  constructor(private readonly mediaListsService: MediaListsService) {}

  @Get()
  @GetMediaListsDocs()
  async getMedialListsByUserId(
    @Query() queries: GetAllMediaListsDto,
    @User() user: OptionalUserDto,
  ) {
    if (queries.userId) {
      return this.mediaListsService.getByUserId(
        queries.userId,
        user?.id,
        true,
      )
    }

    if (!user) {
      throw new UnauthorizedError()
    }

    return this.mediaListsService.getByUserId(user?.id, user?.id, false)
  }

  @Get(":id")
  @GetMediaListByIdDocs()
  async getMedialListById(
    @Param() params: GetMedialListByIdDto,
    @User() user: OptionalUserDto,
  ) {
    return this.mediaListsService.getById(
      params.id,
      user?.id,
      isCuid(params.id),
    )
  }

  @Get(":id/recommendations/limit")
  @UseGuards(AuthGuard)
  @GetMediaListRecommendationsLimitDocs()
  async getMediaListRecommendationsLimit(
    @Param() params: UuidDto,
    @User() user: UserDto,
  ) {
    return this.mediaListsService.getRecommendationsLimit({
      mediaListId: params.id,
      userId: user.id,
    })
  }

  @Post()
  @UseGuards(AuthGuard)
  @CreateMediaListDocs()
  async createMediaList(
    @User() user: UserDto,
    @Body() body: CreateMediaListDto,
  ) {
    return this.mediaListsService.create(user?.id, body)
  }

  @Post(":id/recommendations")
  @HttpCode(HttpStatus.OK)
  @GenerateMediaListRecommendationsDocs()
  @UseGuards(AuthGuard)
  async generateMediaListRecommendations(
    @Param() params: UuidDto,
    @User() user: UserDto,
    @Body() body: GenerateMediaListRecommendationsDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { signal, cleanup } = createResponseAbortController(res)

    try {
      return await this.mediaListsService.generateRecommendations({
        mediaListId: params.id,
        userId: user.id,
        count: body.count,
        sessionId: body.sessionId,
        statuses: body.statuses,
        mediaTypes: body.mediaTypes,
        genres: body.genres,
        signal,
      })
    }
    finally {
      cleanup()
    }
  }

  @Post(":id/clone")
  @UseGuards(AuthGuard)
  @CreateMeidaListCloneDocs()
  async createMediaListClone(
    @Param() params: UuidDto,
    @User() user: UserDto,
    @Body() body: CreateMediaListCloneDto,
  ) {
    return this.mediaListsService.createClone(
      params.id,
      user?.id,
      body,
    )
  }

  @Post(":id/like")
  @UseGuards(AuthGuard)
  @CreataMediaListLikeDocs()
  async createMediaListLike(@Param() params: UuidDto, @User() user: UserDto) {
    return this.mediaListsService.createLike(params.id, user?.id)
  }

  @Delete(":id/like")
  @UseGuards(AuthGuard)
  @DeleteMediaLikeDocs()
  async deleteMediaListLike(@Param() params: UuidDto, @User() user: UserDto) {
    return this.mediaListsService.deleteLike(params.id, user?.id)
  }

  @Patch(":id")
  @UseGuards(AuthGuard)
  @UpdateMediaListDocs()
  async updateMediaList(
    @Param() params: UuidDto,
    @Body() body: UpdateMediaListDto,
    @User() user: UserDto,
  ) {
    return this.mediaListsService.update(params.id, body, user?.id)
  }

  @Delete(":id")
  @UseGuards(AuthGuard)
  @DeleteMediaListDocs()
  async deleteMediaList(@Param() params: UuidDto, @User() user: UserDto) {
    return this.mediaListsService.delete(params.id, user?.id)
  }
}
