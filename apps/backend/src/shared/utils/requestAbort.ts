import type { Response } from "express"

export class RequestAbortedError extends Error {
  constructor(message = "Request aborted by client.") {
    super(message)
    this.name = "AbortError"
  }
}

export function isRequestAbortedError(error: unknown): error is RequestAbortedError {
  return error instanceof RequestAbortedError
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) {
    return
  }

  if (signal.reason instanceof Error) {
    throw signal.reason
  }

  throw new RequestAbortedError()
}

export function combineAbortSignals(
  ...signals: Array<AbortSignal | undefined>
): AbortSignal | undefined {
  const activeSignals = signals.filter((signal): signal is AbortSignal => Boolean(signal))

  if (!activeSignals.length) {
    return undefined
  }

  if (activeSignals.length === 1) {
    return activeSignals[0]
  }

  return AbortSignal.any(activeSignals)
}

export function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return promise
  }

  if (signal.aborted) {
    promise.catch(() => {})
    return Promise.reject(signal.reason instanceof Error ? signal.reason : new RequestAbortedError())
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason instanceof Error ? signal.reason : new RequestAbortedError())
    }

    signal.addEventListener("abort", onAbort, { once: true })

    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort)
        resolve(value)
      },
      (error) => {
        signal.removeEventListener("abort", onAbort)
        reject(error)
      },
    )
  })
}

export function createResponseAbortController(res: Response): {
  signal: AbortSignal
  cleanup: () => void
} {
  const controller = new AbortController()

  const handleClose = () => {
    if (!res.writableEnded && !controller.signal.aborted) {
      controller.abort(new RequestAbortedError())
    }
  }

  if (res.destroyed || (res.closed && !res.writableEnded)) {
    handleClose()
  }
  else {
    res.once("close", handleClose)
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      res.off("close", handleClose)
    },
  }
}
