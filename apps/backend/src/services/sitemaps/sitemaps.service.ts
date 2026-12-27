import { createReadStream, statSync } from "node:fs"
import { resolve, sep } from "node:path"
import * as process from "node:process"
import { Worker } from "node:worker_threads"
import { getMillisecondsFromDays } from "@movie-tracker/utils"
import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { Interval } from "@nestjs/schedule"
import { SitemapFileNotFoundError, SitemapPathAccessDeniedError } from "@/shared/errors/sitemap"

@Injectable()
export class SitemapsService implements OnModuleDestroy {
  private readonly logger = new Logger(SitemapsService.name)
  private activeWorker: Worker | null = null

  constructor(private readonly configService: ConfigService) {}

  async onModuleDestroy() {
    if (this.activeWorker) {
      await this.activeWorker.terminate()
      this.activeWorker = null
    }
  }

  @Interval(getMillisecondsFromDays(7))
  autoGenerate() {
    if (this.configService.get("GENERATE_SITEMAP") === "true") {
      this.generate()
    }
  }

  async generate() {
    if (this.activeWorker) {
      this.logger.warn("Sitemap generation is already in progress, skipping duplicate trigger")
      return
    }

    const worker = new Worker(resolve(__dirname, "sitemapWorker.js"))
    this.activeWorker = worker

    worker.on("error", (error) => {
      this.logger.error(error, "Sitemap worker encountered an error")
    })

    worker.on("exit", (code) => {
      if (this.activeWorker === worker) {
        this.activeWorker = null
      }

      if (code !== 0) {
        this.logger.error(`Sitemap worker exited with code ${code}`)
      }
      else {
        this.logger.log("Sitemap worker completed successfully")
      }
    })
  }

  async readFile(fileLocation: string) {
    const baseDir = resolve(process.cwd(), "sitemaps")
    const filePath = resolve(baseDir, fileLocation)

    if (!filePath.startsWith(baseDir + sep)) {
      throw new SitemapPathAccessDeniedError({ fileLocation })
    }

    try {
      statSync(filePath)

      return createReadStream(filePath)
    }
    catch (error) {
      throw new SitemapFileNotFoundError({ fileLocation, cause: error })
    }
  }
}
