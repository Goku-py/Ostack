import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(fileURLToPath(import.meta.url))
for (const [folder, script] of [
  ['performance', 'benchmark.mjs'],
  ['performance', 'cpu-benchmark.mjs'],
  ['visual', 'check.mjs'],
  ['accessibility', 'run.mjs']
]) {
  const cwd = join(root, folder)
  console.log('Running', folder, script)
  const result = spawnSync(process.execPath, [join(cwd, script)], { cwd, stdio: 'inherit', env: process.env })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
