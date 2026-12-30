export const UserDailyActivityRepositorySymbol = Symbol("userDailyActivityRepository")

export interface UserDailyActivityRepositoryInterface {
  upsert: (args: {
    userId: string
    activityDate: string
    seenAt: Date
    isMutation: boolean
  }) => Promise<void>
}
