// A dynamic code's scans as a CSV file.
//
//   npm run test:scan-export

import assert from 'node:assert/strict'
import { scanCsv } from '../src/lib/scanExport.ts'
import { parseTable } from '../src/lib/spreadsheet.ts'

const headings = { day: 'Day (UTC)', scans: 'Scans', name: 'Name', link: 'Short link', destination: 'Destination now' }
const code = { name: '=HYPERLINK("x")', link: 'https://example.com/r/abc', destination: 'https://example.com/a,b' }
const csv = scanCsv(headings, code, [{ day: '2026-12-01', scans: 3 }, { day: '2026-12-02', scans: 11 }])

assert.ok(csv.startsWith('\ufeff'))
const rows = parseTable(csv)
assert.deepEqual(rows[0], Object.values(headings))
assert.deepEqual(rows[2], ['2026-12-02', '11', `'${code.name}`, code.link, code.destination])
assert.equal(rows.length, 3)

console.log('ok  scans export as CSV, with no cell that runs as a formula')
