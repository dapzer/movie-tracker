import * as fs from "node:fs/promises"
import { resolve } from "node:path"
import * as process from "node:process"
import { createInterface } from "node:readline"
import { PassThrough, Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { ReadableStream as NodeWebReadableStream } from "node:stream/web"
import { createGunzip } from "node:zlib"
import { Injectable, Logger } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { simpleSitemapAndIndex, SitemapItemLoose } from "sitemap"
import { SitemapSourceDataFetchError } from "@/shared/errors/sitemap"

const idRegex = /"id":(\d+)/g
const SITEMAP_ITEM_LIMIT = 10000
const STREAM_HIGH_WATER_MARK = 128

const sitemapLanguages = [
  {
    code: "ru",
    urlPrefix: "",
  },
  {
    code: "en",
    urlPrefix: "/en",
  },
] as const

interface MediaTypeConfig {
  type: string
  fileName: string
}

@Injectable()
export class GenerateDetailsSitemapsService {
  private readonly logger = new Logger("GenerateDetailsSitemapsService")
  private readonly mediaTypes: readonly MediaTypeConfig[] = [
    {
      type: "movie",
      fileName: "movie",
    },
    {
      type: "tv",
      fileName: "tv_series",
    },
    {
      type: "person",
      fileName: "person",
    },
  ]

  constructor(private readonly configService: ConfigService) {
  }

  private formatDate(dayBeforeToday: number = 0): string {
    const dateNow = new Date()
    const date = new Date(dateNow.setDate(dateNow.getDate() - dayBeforeToday))
    const year = date.getFullYear()
    const month = (date.getMonth() + 1).toString().padStart(2, "0")
    const day = date.getDate().toString().padStart(2, "0")

    return `${month}_${day}_${year}`
  }

  private async getSourceData(baseFileName: string): Promise<Response> {
    let tryCount = 0

    while (tryCount < 7) {
      const fileName = `${baseFileName}_ids_${this.formatDate(
        tryCount,
      )}.json.gz`

      const response = await fetch(
        `${this.configService.get("TMDB_FILES_API_URL")}/${fileName}`,
      )

      if (response.ok && response.body) {
        return response
      }

      await response.body?.cancel()
      tryCount = tryCount + 1
    }

    throw new SitemapSourceDataFetchError()
  }

  private async writeWithBackpressure(
    stream: PassThrough,
    item: SitemapItemLoose,
  ): Promise<void> {
    if (stream.destroyed || stream.writableEnded) {
      throw new Error("Sitemap stream closed unexpectedly")
    }

    if (stream.write(item)) {
      return
    }

    await new Promise<void>((resolvePromise, rejectPromise) => {
      function cleanup() {
        stream.off("drain", onDrain)
        stream.off("error", onError)
        stream.off("close", onClose)
      }

      function onDrain() {
        cleanup()
        resolvePromise()
      }

      function onError(error: Error) {
        cleanup()
        rejectPromise(error)
      }

      function onClose() {
        cleanup()
        rejectPromise(new Error("Sitemap stream closed before draining"))
      }

      stream.once("drain", onDrain)
      stream.once("error", onError)
      stream.once("close", onClose)
    })
  }

  private async generateForMediaType(
    mediaType: MediaTypeConfig,
    stagingDir: string,
    clientBaseUrl: string,
  ): Promise<void> {
    const response = await this.getSourceData(mediaType.fileName)
    const sourceStream = Readable.fromWeb(
      response.body as unknown as NodeWebReadableStream<Uint8Array>,
    )
    const gunzip = createGunzip()

    const decompressPromise = pipeline(sourceStream, gunzip)
    // Prevent unhandled rejection if the consumer loop fails before awaiting decompressPromise
    decompressPromise.catch(() => {
    })

    const languageJobs = sitemapLanguages.map((language) => {
      const source = new PassThrough({
        objectMode: true,
        highWaterMark: STREAM_HIGH_WATER_MARK,
      })

      const done = simpleSitemapAndIndex({
        limit: SITEMAP_ITEM_LIMIT,
        hostname: clientBaseUrl,
        sitemapHostname: `${clientBaseUrl}/sitemaps/details/${mediaType.type}/${language.code}/`,
        destinationDir: resolve(stagingDir, mediaType.type, language.code),
        sourceData: source,
        gzip: false,
      })
      done.catch(() => {
      })

      return { language, source, done }
    })

    const rl = createInterface({
      input: gunzip,
      crlfDelay: Infinity,
    })

    let linkCount = 0
    this.logger.log(`Start streaming sitemap generation for ${mediaType.type}...`)

    try {
      for await (const line of rl) {
        for (const match of line.matchAll(idRegex)) {
          const id = match[1]
          linkCount++

          for (const job of languageJobs) {
            await this.writeWithBackpressure(job.source, {
              url: `${job.language.urlPrefix}/details/${mediaType.type}/${id}`,
              priority: 0.7,
            })
          }
        }
      }

      for (const job of languageJobs) {
        job.source.end()
      }

      await Promise.all([
        decompressPromise,
        ...languageJobs.map(job => job.done),
      ])

      this.logger.log(
        `Finish generate sitemap for ${mediaType.type} (${sitemapLanguages.map(l => l.code).join(", ")}). Link count: ${linkCount}.`,
      )
    }
    catch (error) {
      const err = error instanceof Error ? error : new Error(String(error))
      rl.close()
      gunzip.destroy(err)
      sourceStream.destroy(err)
      for (const job of languageJobs) {
        job.source.destroy(err)
      }

      await Promise.allSettled([
        decompressPromise,
        ...languageJobs.map(job => job.done),
      ])

      this.logger.error(
        err,
        `Failed to generate sitemap for ${mediaType.type}!`,
      )
      throw err
    }
  }

  private async pathExists(path: string): Promise<boolean> {
    try {
      await fs.access(path)
      return true
    }
    catch {
      return false
    }
  }

  private async swapSitemapDirectory(
    stagingDir: string,
    targetDir: string,
    backupDir: string,
  ): Promise<void> {
    await fs.rm(backupDir, { force: true, recursive: true })

    const hadTarget = await this.pathExists(targetDir)
    if (hadTarget) {
      await fs.rename(targetDir, backupDir)
    }

    try {
      await fs.rename(stagingDir, targetDir)
    }
    catch (error) {
      if (hadTarget && await this.pathExists(backupDir)) {
        await fs.rename(backupDir, targetDir).catch(() => {
        })
      }
      throw error
    }

    if (hadTarget) {
      await fs.rm(backupDir, { force: true, recursive: true })
    }
  }

  async generate() {
    const baseDir = resolve(process.cwd(), "sitemaps")
    const targetDir = resolve(baseDir, "details")
    const stagingDir = resolve(baseDir, ".details-tmp")
    const backupDir = resolve(baseDir, ".details-old")
    const clientBaseUrl = this.configService.get("CLIENT_BASE_URL")

    await fs.mkdir(baseDir, { recursive: true })
    await fs.rm(stagingDir, { force: true, recursive: true })

    try {
      for (const mediaType of this.mediaTypes) {
        await this.generateForMediaType(mediaType, stagingDir, clientBaseUrl)
      }

      await this.swapSitemapDirectory(stagingDir, targetDir, backupDir)
    }
    finally {
      await fs.rm(stagingDir, { force: true, recursive: true }).catch(() => {
      })
    }
  }
}
