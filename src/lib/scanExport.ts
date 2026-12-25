// A dynamic code's scans as a CSV file: the counts by day that its card charts,
// with the code they belong to on every line so several files can be put
// together in one sheet. Nothing about who scanned is held, so none is here.

/** How far back to ask. Scan records are kept for twelve months. */
export const EXPORT_DAYS = 400

export interface ScanHeadings {
  day: string
  scans: string
  name: string
  link: string
  destination: string
}

/** One cell. A spreadsheet runs a cell that starts like a formula, and these
 *  hold text people typed, so such a cell is marked as text. */
function cell(value: string | number): string {
  let s = String(value)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function scanCsv(
  headings: ScanHeadings,
  code: { name: string; link: string; destination: string },
  days: readonly { day: string; scans: number }[],
): string {
  const lines = [
    [headings.day, headings.scans, headings.name, headings.link, headings.destination],
    ...days.map((d) => [d.day, d.scans, code.name, code.link, code.destination]),
  ]
  // The byte order mark is what makes Excel read accented names correctly.
  return `\ufeff${lines.map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`
}
