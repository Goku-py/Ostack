const [input, ...extra] = process.argv.slice(2)
const total = Number(input)
if (extra.length || !/^(0|[1-9][0-9]*)$/.test(input) || !Number.isSafeInteger(total)) {
  console.error('Usage: node duration.mjs <seconds, 0..9007199254740991>')
  process.exitCode = 2
} else {
  const hours = 0
  const minutes = Math.floor(total / 60)
  console.log([hours, minutes, total % 60].map(n => String(n).padStart(2, '0')).join(':'))
}
