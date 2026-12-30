import { Injectable, NestMiddleware } from "@nestjs/common"
import { NextFunction, Request, Response } from "express"
import { UserActivityService } from "@/services/userActivity/userActivity.service"

const MUTATING_HTTP_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"])

const EXCLUDED_PATH_PREFIXES = [
  "/api/health",
  "/api/proxy/image",
  "/api/sitemaps",
  "/api/open-graph-images",
]

const NON_MUTATION_PATH_PREFIXES = [
  "/api/auth",
  "/api/media-list-views",
]

function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`)
}

@Injectable()
export class UserActivityMiddleware implements NestMiddleware {
  constructor(private readonly userActivityService: UserActivityService) {}

  use(req: Request, res: Response, next: NextFunction) {
    if (req.method === "OPTIONS") {
      next()
      return
    }

    const path = req.originalUrl.split("?")[0]

    if (
      EXCLUDED_PATH_PREFIXES.some(prefix => matchesPrefix(path, prefix))
    ) {
      next()
      return
    }

    const initialUserId = req.session?.user?.id

    res.on("finish", () => {
      if (res.statusCode >= 500) {
        return
      }

      const userId = req.session?.user?.id ?? initialUserId
      if (!userId) {
        return
      }

      const isSuccessfulMutation
        = MUTATING_HTTP_METHODS.has(req.method)
          && res.statusCode >= 200
          && res.statusCode < 300
          && !NON_MUTATION_PATH_PREFIXES.some(prefix => matchesPrefix(path, prefix))

      this.userActivityService.track({
        userId,
        isMutation: isSuccessfulMutation,
      })
    })

    next()
  }
}
