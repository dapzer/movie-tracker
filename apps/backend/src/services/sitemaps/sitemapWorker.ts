import process from "node:process"
import { parentPort } from "node:worker_threads"
import { ConfigService } from "@nestjs/config"
import { GenerateDetailsSitemapsService } from "@/services/sitemaps/generateDetailsSitemap/generateDetailsSitemap.service"
import "dotenv/config"

async function run() {
  const configService = new ConfigService()
  const generateDetailsSitemapsService = new GenerateDetailsSitemapsService(
    configService,
  )

  await generateDetailsSitemapsService.generate()
  parentPort?.postMessage({ status: "done" })
}

run().catch((error) => {
  console.error("Sitemap worker failed:", error)
  process.exitCode = 1
})
