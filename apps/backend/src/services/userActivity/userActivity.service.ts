import { getMillisecondsFromMins } from "@movie-tracker/utils"
import { CACHE_MANAGER } from "@nestjs/cache-manager"
import { Inject, Injectable, Logger } from "@nestjs/common"
import { Cache } from "cache-manager"
import {
  UserDailyActivityRepositoryInterface,
  UserDailyActivityRepositorySymbol,
} from "@/repositories/userDailyActivity/UserDailyActivityRepositoryInterface"

@Injectable()
export class UserActivityService {
  private readonly logger = new Logger(UserActivityService.name)

  constructor(
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    @Inject(UserDailyActivityRepositorySymbol)
    private readonly userDailyActivityRepository: UserDailyActivityRepositoryInterface,
  ) {}

  track(args: { userId: string, isMutation: boolean }): void {
    void this.record(args).catch((error: unknown) => {
      this.logger.warn({
        err: error,
        userId: args.userId,
        isMutation: args.isMutation,
      }, "Failed to track user activity")
    })
  }

  private async record(args: { userId: string, isMutation: boolean }): Promise<void> {
    const { userId, isMutation } = args
    const now = new Date()
    const activityDate = now.toISOString().slice(0, 10)
    const seenKey = `userActivity:seen:${userId}:${activityDate}`
    const mutatedKey = `userActivity:mutated:${userId}:${activityDate}`

    const throttleKey = isMutation ? mutatedKey : seenKey
    const alreadyTracked = await this.cacheManager.get<number>(throttleKey)

    if (alreadyTracked) {
      return
    }

    const keysToSet = isMutation ? [seenKey, mutatedKey] : [seenKey]

    await Promise.all(
      keysToSet.map(key => this.cacheManager.set(key, 1, getMillisecondsFromMins(15))),
    )

    try {
      await this.userDailyActivityRepository.upsert({
        userId,
        activityDate,
        seenAt: now,
        isMutation,
      })
    }
    catch (error) {
      await Promise.allSettled(keysToSet.map(key => this.cacheManager.del(key)))
      throw error
    }
  }
}
