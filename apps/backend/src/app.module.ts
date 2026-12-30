import KeyvRedis from "@keyv/redis"
import { getMillisecondsFromHours, getMillisecondsFromMins } from "@movie-tracker/utils"
import { ThrottlerStorageRedisService } from "@nest-lab/throttler-storage-redis"
import { CacheModule } from "@nestjs/cache-manager"
import { MiddlewareConsumer, Module, NestModule, RequestMethod } from "@nestjs/common"
import { ConfigModule, ConfigService } from "@nestjs/config"
import { ScheduleModule } from "@nestjs/schedule"
import { ThrottlerModule } from "@nestjs/throttler"
import { createClient } from "@redis/client"
import { LoggerModule } from "nestjs-pino"
import { NodeRedisAdapter } from "redlock-universal"
import { HttpDeliveryModule } from "@/delivery/http/httpDelivery.module"
import { DrizzleModule } from "@/services/drizzle/drizzle.module"
import { MailModule } from "@/services/mail/mail.module"
import { RedlockModule } from "@/services/redlock/redlock.module"
import { UserActivityMiddleware } from "@/services/userActivity/userActivity.middleware"
import { UserActivityServiceModule } from "@/services/userActivity/userActivity.module"
import { config } from "@/shared/constants"
import { envSchema } from "@/shared/schemas/envSchema"

@Module({
  imports: [
    ConfigModule.forRoot({ validate: env => envSchema.parse(env), isGlobal: true }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => {
        return {
          throttlers: [
            {
              name: "default",
              limit: Number.MAX_SAFE_INTEGER,
              ttl: 1000,
            },
          ],
          storage: new ThrottlerStorageRedisService(
            configService.get("REDIS_URL")!,
          ),
        }
      },
      inject: [ConfigService],
    }),
    CacheModule.registerAsync({
      isGlobal: true,
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => {
        return {
          stores: [
            new KeyvRedis(configService.get("REDIS_URL")),
          ],
          namespace: "MT",
          ttl: getMillisecondsFromHours(4),
        }
      },
      inject: [ConfigService],
    }),
    RedlockModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => {
        const client = createClient({
          url: configService.get("REDIS_URL"),
        })
        await client.connect()

        return {
          nodes: [
            new NodeRedisAdapter(client),
          ],
          defaultTtl: getMillisecondsFromMins(1),
        }
      },
      inject: [ConfigService],
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        autoLogging: false,
        level: config.NODE_ENV !== "production" ? "debug" : "info",
        transport: config.NODE_ENV !== "production"
          ? { target: "pino-pretty" }
          : undefined,
        serializers: {
          req: () => undefined,
          res: () => undefined,
        },
      },
      forRoutes: [{ path: "/*path", method: RequestMethod.ALL }],
    }),
    DrizzleModule,
    MailModule,
    UserActivityServiceModule,
    HttpDeliveryModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(UserActivityMiddleware)
      .forRoutes({ path: "/*path", method: RequestMethod.ALL })
  }
}
