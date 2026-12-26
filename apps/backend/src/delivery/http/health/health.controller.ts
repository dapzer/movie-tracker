import { sql } from "@movie-tracker/database/drizzle"
import { Controller, Get, ServiceUnavailableException } from "@nestjs/common"
import { ApiOperation, ApiTags } from "@nestjs/swagger"
import { DrizzleService } from "@/services/drizzle/drizzle.service"

@ApiTags("Health")
@Controller("health")
export class HealthController {
  constructor(private readonly drizzle: DrizzleService) {}

  @Get(["", "live"])
  @ApiOperation({ summary: "Liveness probe endpoint" })
  live() {
    return { status: "ok" }
  }

  @Get("ready")
  @ApiOperation({ summary: "Readiness probe endpoint" })
  async ready() {
    try {
      await this.drizzle.client.execute(sql`SELECT 1`)
      return { status: "ok", database: "up" }
    }
    catch {
      throw new ServiceUnavailableException({ status: "error", database: "down" })
    }
  }
}
