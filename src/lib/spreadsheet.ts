// Reading the rows for "Many codes from a spreadsheet": a CSV file, or cells
// pasted from a spreadsheet (which arrive tab-separated). Nothing is uploaded.

/** The most codes made in one go: each is a picture held in memory until the
 *  ZIP is saved. */
export const BULK_LIMIT = 500

/** A file's text. Excel on Windows still saves CSV in its old Western encoding,
 *  so anything that is not valid UTF-8 is read as that. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** The separator the rows use. A tab wins outright (pasted cells). A comma or
 *  semicolon counts only when at least half the lines have it, so a list of
 *  links with the odd comma in one stays a single column. */
function delimiterOf(text: string): string {
  if (text.includes('\t')) return '\t'
  const lines = text
    .split(/\r\n|\r|\n/)
    .filter((l) => l.trim())
    .slice(0, 20)
    // Separators inside quotes say nothing about the columns.
    .map((l) => l.replace(/"[^"]*"/g, ''))
  let best = ''
  let most = 0
  for (const d of [',', ';']) {
    const having = lines.filter((l) => l.includes(d)).length
    if (having > most && having * 2 >= lines.length) {
      best = d
      most = having
    }
  }
  return best
}

/** Rows of trimmed cells, with blank rows left out. Quoted cells may hold the
 *  separator, line breaks and doubled quotes. */
export function parseTable(input: string): string[][] {
  const text = input.replace(/^\ufeff/, '')
  const delimiter = delimiterOf(text)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const endCell = () => {
    row.push(cell.trim())
    cell = ''
  }
  const endRow = () => {
    endCell()
    if (row.some((c) => c)) rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (text[i + 1] === '"') cell += text[i++]
      else quoted = false
    } else if (ch === '"' && !cell.trim()) {
      quoted = true
      cell = ''
    } else if (ch === delimiter) {
      endCell()
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      endRow()
    } else {
      cell += ch
    }
  }
  if (cell || row.length) endRow()
  return rows
}

const HEADINGS = /^(name|title|label|file ?name|url|link|address|web ?site|content|contents|text|data|code|value)s?$/i

const looksLikeLink = (s: string) => /^([a-z][a-z0-9+.-]*:|www\.)/i.test(s)

/** Whether the first row names the columns rather than being a code. */
export function hasHeadings(rows: string[][]): boolean {
  return rows.length > 1 && rows[0].some((c) => HEADINGS.test(c)) && !rows[0].some(looksLikeLink)
}

/** Which columns hold the code and its file name, as a first guess. */
export function guessColumns(rows: string[][]): { content: number; name: number | null } {
  const width = Math.max(0, ...rows.map((r) => r.length))
  if (width < 2) return { content: 0, name: null }
  // The column with the most links holds the content; with none, the second.
  const links = Array.from({ length: width }, (_, c) => rows.filter((r) => looksLikeLink(r[c] ?? '')).length)
  const most = Math.max(...links)
  const content = most > 0 ? links.indexOf(most) : 1
  return { content, name: content === 0 ? 1 : 0 }
}

export interface BulkRow {
  /** The row's number in the sheet, for saying which one failed. */
  row: number
  name: string
  data: string
}

/** One code per row that has something to hold. */
export function bulkRows(
  table: string[][],
  columns: { content: number; name: number | null },
  skipFirst: boolean,
): BulkRow[] {
  const out: BulkRow[] = []
  table.forEach((cells, i) => {
    if (skipFirst && i === 0) return
    const data = cells[columns.content] ?? ''
    if (data) out.push({ row: i + 1, data, name: columns.name === null ? '' : (cells[columns.name] ?? '') })
  })
  return out
}

/** A different, safe file name for every row. Letters of any alphabet are
 *  kept; a row with no name is numbered. */
export function fileNames(rows: BulkRow[], extension: string): string[] {
  const taken = new Set<string>()
  return rows.map((r) => {
    const stem =
      Array.from(r.name.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-'))
        .slice(0, 60)
        .join('')
        .replace(/^-+|-+$/g, '') || `code-${r.row}`
    let name = stem
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${stem}-${n}`
    taken.add(name.toLowerCase())
    return `${name}.${extension}`
  })
}
