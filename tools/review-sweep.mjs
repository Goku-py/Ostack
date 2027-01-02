import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { planReviewSweep } from '../core/review/sweep.mjs'

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2)
  if (args.length !== 1) {
    console.error('Usage: node tools/review-sweep.mjs <snapshot.json>')
    process.exitCode = 1
  } else {
    try {
      let snapshot
      try { snapshot = JSON.parse(readFileSync(args[0], 'utf8')) }
      catch { throw new Error('Cannot read a valid JSON snapshot') }
      console.log(JSON.stringify(planReviewSweep(snapshot), null, 2))
    } catch (error) {
      console.error(error.message)
      process.exitCode = 1
    }
  }
}
