// Designs saved on this device, with two accounts in one browser
// (src/lib/localDesigns.ts, src/lib/deviceOwner.ts).
//
//   npm run test:account-designs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CONFIG } from '@unisim/qr'
import { setDeviceOwner } from '../src/lib/deviceOwner.ts'
import { loadLocalDesigns, removeLocalDesigns, restoreLocalDesigns, saveLocalDesign, setDesignAside } from '../src/lib/localDesigns.ts'

const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) }
const config = (data, over = {}) => ({ ...DEFAULT_CONFIG, data: `https://example.com/${data}`, ...over })
const save = (name, over) => saveLocalDesign({ name, config: config(name, over), thumbnail: 'data:,' })
const names = (who) => { setDeviceOwner(who); return loadLocalDesigns().map((d) => d.name).sort() }
test.beforeEach(() => { store.clear(); setDeviceOwner(null) })

test('each account sees its own and everybody’s', () => {
  save('shared')
  setDeviceOwner('a'); save('a')
  setDeviceOwner('b'); save('b')
  assert.deepEqual(names('a'), ['a', 'shared'])
  assert.deepEqual(names('b'), ['b', 'shared'])
  assert.deepEqual(names(null), ['shared'])
})

test('a changed one of everybody’s becomes the account’s, an unchanged one doesn’t', () => {
  save('shared')
  setDeviceOwner('a')
  save('shared')
  assert.deepEqual(names('b'), ['shared'])
  setDeviceOwner('a')
  save('shared', { fgColor: '#123456' })
  assert.deepEqual(names('a'), ['shared'])
  assert.deepEqual(names('b'), [])
})

test('removing and restoring touch only what the account sees', () => {
  save('shared')
  setDeviceOwner('a'); save('a')
  const backup = loadLocalDesigns()
  setDeviceOwner('b'); save('b')
  removeLocalDesigns(backup.map((d) => d.id))
  assert.deepEqual(names('b'), ['b'])
  assert.deepEqual(names('a'), ['a'])
  setDeviceOwner('b')
  assert.equal(restoreLocalDesigns(backup).added, 2)
  assert.deepEqual(names('b'), ['a', 'b', 'shared'])
  assert.deepEqual(names('a'), ['a'])
})

test('the account is not written into a design', () => {
  setDeviceOwner('a'); save('a')
  assert.equal('owner' in JSON.parse(store.get('unisim.qr.designs.v1:a'))[0], false)
})

test('the code an account was editing is put in its list, once', () => {
  setDeviceOwner('a')
  assert.equal(setDesignAside(config('editing')), true)
  assert.equal(setDesignAside(config('editing')), true)
  assert.equal(setDesignAside(DEFAULT_CONFIG), true)
  assert.equal(loadLocalDesigns().length, 1)
  assert.deepEqual(names('b'), [])
})
