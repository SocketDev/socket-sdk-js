/**
 * @file Run development commands and report their exit status and output.
 */
import {
  spawn as spawnChild,
  spawnSync as spawnChildSync,
} from 'node:child_process'

import type {
  SpawnOptions as NodeSpawnOptions,
  SpawnSyncOptions as NodeSpawnSyncOptions,
} from 'node:child_process'

export type SpawnOptions = NodeSpawnOptions & {
  stdioString?: boolean | undefined
  throws?: boolean | undefined
}
export type SpawnSyncOptions = NodeSpawnSyncOptions & {
  stdioString?: boolean | undefined
}

export function spawn(
  command: string,
  args: readonly string[],
  options: SpawnOptions = {},
) {
  const { stdioString: _stdioString, throws = true, ...childOptions } = options
  return new Promise<{
    code: number | null
    signal: NodeJS.Signals | null
    stdout: string
    stderr: string
  }>((resolve, reject) => {
    const child = spawnChild(command, [...args], childOptions)
    let stdout = ''
    let stderr = ''
    child.stdout?.setEncoding('utf8').on('data', chunk => {
      stdout += String(chunk)
    })
    child.stderr?.setEncoding('utf8').on('data', chunk => {
      stderr += String(chunk)
    })
    child.once('error', reject)
    child.once('close', (code, signal) => {
      const result = { code, signal, stdout, stderr }
      if (throws && code !== 0) {
        reject(
          Object.assign(
            new Error(`${command} exited with ${signal ?? code}`),
            result,
          ),
        )
      } else {
        resolve(result)
      }
    })
  })
}

export function spawnSync(
  command: string,
  args: readonly string[],
  options: SpawnSyncOptions = {},
) {
  const { stdioString, ...childOptions } = options
  return spawnChildSync(command, [...args], {
    ...childOptions,
    ...(stdioString ? { encoding: 'utf8' } : {}),
  })
}
