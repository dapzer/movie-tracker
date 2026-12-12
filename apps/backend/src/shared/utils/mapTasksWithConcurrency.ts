import { throwIfAborted } from "@/shared/utils/requestAbort"

export async function mapTasksWithConcurrency<T, R>(args: {
  items: T[]
  concurrency: number
  signal?: AbortSignal
  fn: (item: T) => Promise<R>
}): Promise<R[]> {
  throwIfAborted(args.signal)

  const results: R[] = Array.from({ length: args.items.length })
  let nextIndex = 0
  let hasFailed = false

  const workers = Array.from({ length: Math.min(args.concurrency, args.items.length) }, async () => {
    while (nextIndex < args.items.length && !hasFailed) {
      throwIfAborted(args.signal)
      const currentIndex = nextIndex
      nextIndex += 1
      try {
        results[currentIndex] = await args.fn(args.items[currentIndex])
      }
      catch (error) {
        hasFailed = true
        throw error
      }
    }
  })

  await Promise.all(workers)

  return results
}
