// Make a QR code's modules and read them back, for the tests.
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const qrcode = require('qrcode-generator')
const { BinaryBitmap, DecodeHintType, HybridBinarizer, QRCodeReader, RGBLuminanceSource } = require('@zxing/library')

/** Encode `payload` exactly as qr-code-styling does (byte mode outside digits
 *  and capitals), paint it 4 px to a module, and read it back. */
export function roundTrip(payload) {
  const qr = qrcode(0, 'H')
  const mode = /^[0-9]*$/.test(payload) ? 'Numeric' : /^[0-9A-Z $%*+\-./:]*$/.test(payload) ? 'Alphanumeric' : 'Byte'
  qr.addData(payload, mode)
  qr.make()
  const count = qr.getModuleCount()
  const scale = 4
  const quiet = 4
  const side = (count + quiet * 2) * scale
  const pixels = new Uint8ClampedArray(side * side).fill(255)
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (!qr.isDark(y, x)) continue
      for (let dy = 0; dy < scale; dy++) {
        const at = ((y + quiet) * scale + dy) * side + (x + quiet) * scale
        pixels.fill(0, at, at + scale)
      }
    }
  }
  const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixels, side, side)))
  return new QRCodeReader().decode(bitmap, new Map([[DecodeHintType.PURE_BARCODE, true]])).getText()
}
