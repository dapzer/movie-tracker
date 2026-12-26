import { Module } from "@nestjs/common"
import { HealthController } from "@/delivery/http/health/health.controller"

@Module({
  controllers: [HealthController],
})
export class HealthModule {}
