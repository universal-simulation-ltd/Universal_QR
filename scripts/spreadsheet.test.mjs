// Many codes from a spreadsheet: reading the rows, and every code decoding back
// to what its row said.
//
//   npm run test:spreadsheet

import assert from 'node:assert/strict'
import { bulkRows, decodeText, fileNames, guessColumns, hasHeadings, parseTable } from '../src/lib/spreadsheet.ts'
import { qrText } from '../src/lib/qrPayload.ts'
import { roundTrip } from './qrRoundTrip.mjs'

const csv = [
  'Name,Link',
  'Table 1,https://example.com/menu?table=1',
  '"Smith, Ada","https://example.com/?q=a,b"',
  'Café,"He said ""hello"", then\nleft"',
  'Łódź,https://example.com/łódź',
  '',
  'Table 1,https://example.com/menu?table=2',
  'Empty,',
].join('\r\n')

const table = parseTable('\ufeff' + csv)
assert.equal(table.length, 7)
assert.equal(hasHeadings(table), true)
const columns = guessColumns(table.slice(1))
assert.deepEqual(columns, { content: 1, name: 0 })
const rows = bulkRows(table, columns, true)
assert.deepEqual(
  rows.map((r) => [r.row, r.name, r.data]),
  [
    [2, 'Table 1', 'https://example.com/menu?table=1'],
    [3, 'Smith, Ada', 'https://example.com/?q=a,b'],
    [4, 'Café', 'He said "hello", then\nleft'],
    [5, 'Łódź', 'https://example.com/łódź'],
    [6, 'Table 1', 'https://example.com/menu?table=2'],
  ],
)

// Every one of them reads back as its row said.
for (const r of rows) assert.equal(roundTrip(qrText(r.data)), r.data, `row ${r.row}`)

// File names are all different, safe, and keep other alphabets.
assert.deepEqual(fileNames(rows, 'png'), ['Table-1.png', 'Smith-Ada.png', 'Café.png', 'Łódź.png', 'Table-1-2.png'])
assert.deepEqual(fileNames([{ row: 4, name: '../..', data: 'x' }, { row: 5, name: '', data: 'x' }], 'svg'), ['code-4.svg', 'code-5.svg'])

// Cells pasted from a spreadsheet are tab-separated, and may hold commas.
assert.deepEqual(parseTable('a, b\thttps://example.com\nc\thttps://example.org'), [
  ['a, b', 'https://example.com'],
  ['c', 'https://example.org'],
])
// Semicolons (spreadsheets set to a comma decimal point).
assert.deepEqual(parseTable('x;1,5\ny;2'), [['x', '1,5'], ['y', '2']])
// A plain list of links, one with a comma in it, stays one column.
const list = parseTable('https://a.example\nhttps://b.example/?p=1,2\nhttps://c.example')
assert.deepEqual(list.map((r) => r.length), [1, 1, 1])
assert.equal(hasHeadings(list), false)
assert.deepEqual(guessColumns(list), { content: 0, name: null })

// UTF-8, and the old Western encoding Excel still writes.
assert.equal(decodeText(new TextEncoder().encode('Café')), 'Café')
assert.equal(decodeText(new Uint8Array([0x43, 0x61, 0x66, 0xe9])), 'Café')

console.log(`ok  rows read, and all ${rows.length} codes decode to their input`)
