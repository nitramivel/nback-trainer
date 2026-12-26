// Fails the build if the JavaScript needed for first paint grows past the budget.
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const BUDGET_KB = 200
const html = readFileSync('dist/index.html', 'utf8')
const files = new Set([...html.matchAll(/(?:src|href)="\.\/([^"]+\.js)"/g)].map((m) => m[1]))
if (files.size === 0) throw new Error('No scripts found in dist/index.html')
const total = [...files].reduce((sum, f) => sum + gzipSync(readFileSync(`dist/${f}`)).length, 0) / 1024
console.log(`Initial JavaScript: ${total.toFixed(1)} KB gzipped (budget ${BUDGET_KB} KB)`)
if (total > BUDGET_KB) process.exit(1)
