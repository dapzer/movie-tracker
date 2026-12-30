import { Module } from "@nestjs/common"
import { DrizzleUserDailyActivityRepository } from "@/repositories/userDailyActivity/DrizzleUserDailyActivityRepository"
import { UserDailyActivityRepositorySymbol } from "@/repositories/userDailyActivity/UserDailyActivityRepositoryInterface"
import { UserActivityMiddleware } from "@/services/userActivity/userActivity.middleware"
import { UserActivityService } from "@/services/userActivity/userActivity.service"

@Module({
  providers: [
    UserActivityService,
    UserActivityMiddleware,
    { provide: UserDailyActivityRepositorySymbol, useClass: DrizzleUserDailyActivityRepository },
  ],
  exports: [UserActivityService, UserActivityMiddleware],
})
export class UserActivityServiceModule {}
