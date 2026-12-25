// Backing saved designs up to a file and restoring them.
//
//   npm run test:design-file

import assert from 'node:assert/strict'
import { DEFAULT_CONFIG } from '@unisim/qr'
import { backupText, mergeDesigns, readBackup } from '../src/lib/designFile.ts'

const picture = 'data:image/png;base64,iVBORw0KGgo='
const design = (id, name, config = {}) => ({
  id,
  name,
  config: { ...DEFAULT_CONFIG, data: `https://example.com/${name}`, ...config },
  thumbnail: picture,
  createdAt: '2026-12-25T10:00:00.000Z',
})

// Everything saved comes back exactly.
const saved = [
  design('a', 'one', { logoDataUrl: picture, frameShape: 'star', starPlacement: 'behind', fgColor: '#123456' }),
  { ...design('b', 'wifi', { data: 'WIFI:T:WPA;S:Café;P:x;;' }), contentKind: 'wifi', contentFields: { ssid: 'Café', password: 'x' } },
]
assert.deepEqual(readBackup(backupText(saved)), { designs: saved, unreadable: 0 })
// A byte order mark is not a reason to refuse the file.
assert.equal(readBackup('\ufeff' + backupText(saved)).designs.length, 2)

// Not a backup file.
for (const text of ['', 'name,link', '[]', '{}', '{"app":"other","type":"designs","designs":[]}']) {
  assert.equal(readBackup(text), null, text)
}

// Restoring the same file twice adds nothing, and nothing saved is replaced.
const merged = mergeDesigns(saved, readBackup(backupText(saved)).designs, () => 'new')
assert.equal(merged.added, 0)
assert.equal(merged.skipped, 2)
assert.deepEqual(merged.designs, saved)

// A different look for the same link is kept beside the old one, under a new id.
const changed = design('a', 'one', { fgColor: '#ff0000' })
const both = mergeDesigns(saved, [changed], () => 'new')
assert.equal(both.added, 1)
assert.deepEqual(both.designs.slice(0, 2), saved)
assert.equal(both.designs[2].id, 'new')

// A tampered file brings nothing but its usable settings.
const hostile = readBackup(
  JSON.stringify({
    app: 'universal-qr',
    type: 'designs',
    designs: [
      {
        name: 'x',
        thumbnail: 'https://tracker.example/p.png',
        config: {
          data: 'hello',
          logoDataUrl: 'https://tracker.example/logo.png',
          fgColor: '"><script>alert(1)</script>',
          frameShape: 'blob',
          size: 100000,
          margin: 'wide',
          evil: true,
        },
      },
      { name: 'no code', config: { data: '  ' } },
      null,
    ],
  }),
)
assert.equal(hostile.unreadable, 2)
assert.equal(hostile.designs.length, 1)
const [h] = hostile.designs
assert.equal(h.thumbnail, '')
assert.equal(h.config.logoDataUrl, null)
assert.equal(h.config.fgColor, DEFAULT_CONFIG.fgColor)
assert.equal(h.config.frameShape, DEFAULT_CONFIG.frameShape)
assert.equal(h.config.margin, DEFAULT_CONFIG.margin)
assert.equal(h.config.size, 2048)
assert.equal('evil' in h.config, false)

console.log('ok  backup, restore and refusal of tampered files')
