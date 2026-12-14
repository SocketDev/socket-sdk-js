/**
 * @file SDK abort signal and cancellable delays.
 */
let shutdownController: AbortController | undefined

/**
 * Shared by SDK clients that were constructed without an explicit signal.
 */
export function getAbortController(): AbortController {
  return (shutdownController ??= new AbortController())
}

export function getAbortSignal(): AbortSignal {
  return getAbortController().signal
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const abort = () => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', abort, { once: true })
  })
}
