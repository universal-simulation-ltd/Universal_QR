// Every payload must come back out of a QR code as it went in.
//
//   npm run test:qr-payload
//
// Builds the modules with the same encoder qr-code-styling uses, at the same
// error-correction level, and reads them with the reader the app scans with.

import assert from 'node:assert/strict'
import { qrText } from '../src/lib/qrPayload.ts'
import { roundTrip } from './qrRoundTrip.mjs'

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
