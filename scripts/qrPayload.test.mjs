// Every payload must come back out of a QR code as it went in.
//
//   npm run test:qr-payload
//
// Builds the modules with the same encoder qr-code-styling uses, at the same
// error-correction level, and reads them with the reader the app scans with.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { qrText } from '../src/lib/qrPayload.ts'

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

const SAMPLES = [
  'https://www.unisim.co.uk/qr-app?a=1&b=2',
  '0123456789',
  'HELLO WORLD',
  'Café Noël, façade',
  'Łódź, Şişli, ğüzel, İstanbul',
  '東京都渋谷区',
  'Привет, мир',
  'Party 🎉 at 8',
  'BEGIN:VCARD\nVERSION:3.0\nN:Müller;Jürgen\nFN:Jürgen Müller\nEND:VCARD',
  'WIFI:T:WPA;S:Café Zoë;P:pässwörd\\;1;;',
  'x'.repeat(600),
]

for (const text of SAMPLES) {
  assert.equal(roundTrip(qrText(text)), text, `did not read back: ${text.slice(0, 40)}`)
}

// ASCII is passed through untouched, so codes made before draw the same.
assert.equal(qrText('https://unisim.co.uk'), 'https://unisim.co.uk')

console.log(`ok  ${SAMPLES.length} payloads read back as typed`)
