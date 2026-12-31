import { readFileSync } from 'node:fs'
import { validateFeatureVerification } from '../core/verification/feature-map.mjs'

const [mapPath, reportPath, contextPath, ...extra] = process.argv.slice(2)
try {
  if (!mapPath || !reportPath || !contextPath || extra.length)
    throw new Error('usage: node tools/check-feature-verification.mjs <map.json> <report.json> <trusted-context.json>')
  const read = path => JSON.parse(readFileSync(path, 'utf8'))
  const result = validateFeatureVerification(read(mapPath), read(reportPath), read(contextPath))
  console.log(JSON.stringify(result, null, 2))
  if (!result.ok) process.exitCode = 1
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
