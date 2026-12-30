import { userDailyActivity } from "@movie-tracker/database"
import { Injectable } from "@nestjs/common"
import { UserDailyActivityRepositoryInterface } from "@/repositories/userDailyActivity/UserDailyActivityRepositoryInterface"
import { DrizzleService } from "@/services/drizzle/drizzle.service"

@Injectable()
export class DrizzleUserDailyActivityRepository implements UserDailyActivityRepositoryInterface {
  constructor(private readonly drizzle: DrizzleService) {}

  async upsert(args: Parameters<UserDailyActivityRepositoryInterface["upsert"]>[0]) {
    const { userId, activityDate, seenAt, isMutation } = args

    await this.drizzle.client
      .insert(userDailyActivity)
      .values({
        userId,
        activityDate,
        firstSeenAt: seenAt,
        lastSeenAt: seenAt,
        lastMutatedAt: isMutation ? seenAt : null,
      })
      .onConflictDoUpdate({
        target: [userDailyActivity.userId, userDailyActivity.activityDate],
        set: isMutation
          ? {
              lastSeenAt: seenAt,
              lastMutatedAt: seenAt,
            }
          : {
              lastSeenAt: seenAt,
            },
      })
  }
}
