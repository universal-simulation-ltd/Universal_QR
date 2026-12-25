// Making the codes for "Many codes from a spreadsheet": each row drawn with the
// design on screen, read back from the picture that was made, and packed into
// one ZIP. All on this device.
import { createZip } from '@unisim/media'
import type { QrConfig } from '@unisim/qr'
import { renderQrBlob } from './download'
import { fileNames, type BulkRow } from './spreadsheet'

export type BulkFormat = 'png' | 'svg'

export interface BulkResult {
  zip: Blob | null
  made: number
  /** Rows that could not be drawn (too much text for one code). */
  failed: number[]
  /** Rows whose code is in the ZIP but did not read back as typed. */
  unread: number[]
}

async function readBack(blob: Blob): Promise<string | null> {
  const { BrowserQRCodeReader } = await import('@zxing/browser')
  const reader = new BrowserQRCodeReader()
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    // At full size, then smaller: rounded and dotted styles often read only
    // once the gaps between the dots have closed up.
    for (const side of [img.naturalWidth || 512, 400, 240]) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = side
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      // A transparent background is read as it would print, on white.
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, side, side)
      ctx.drawImage(img, 0, 0, side, side)
      try {
        return reader.decodeFromCanvas(canvas).getText()
      } catch {
        /* not found at this size */
      }
    }
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function makeBulkZip(
  design: QrConfig,
  rows: BulkRow[],
  format: BulkFormat,
  onProgress: (done: number) => void,
  cancelled: () => boolean,
): Promise<BulkResult> {
  const names = fileNames(rows, format)
  const files: { name: string; blob: Blob }[] = []
  const failed: number[] = []
  const unread: number[] = []
  for (let i = 0; i < rows.length && !cancelled(); i++) {
    const { row, data, name } = rows[i]
    try {
      const { blob } = await renderQrBlob({ ...design, data, name }, format)
      if ((await readBack(blob)) !== data) unread.push(row)
      files.push({ name: names[i], blob })
    } catch (err) {
      console.warn(`[qr] row ${row} could not be made:`, err)
      failed.push(row)
    }
    onProgress(i + 1)
    // Let the page draw the count and answer Cancel.
    await new Promise((r) => setTimeout(r, 0))
  }
  const zip = !cancelled() && files.length > 0 ? await createZip(files) : null
  return { zip, made: files.length, failed, unread }
}
