import { DEFAULT_CONFIG, qrDisplayName, type QrConfig } from '@unisim/qr'
import type { ContentKind } from '../stores/qrStore'
import { accountKey } from './accountCopy.ts'
import { mergeDesigns, sameness } from './designFile.ts'
import { deviceOwner } from './deviceOwner.ts'

// ── Saved-on-this-device QR designs ──────────────────────────────────────────
// A free, no-account way to keep the QR codes you design in this browser and
// reopen them later. We store the whole QrConfig (which already carries any
// uploaded centre logo as a data URI) plus a small rendered thumbnail for the
// gallery. Nothing leaves the device — the cloud counterpart is a Universal ID
// sign-in link, since Universal QR itself never talks to a backend.
//
// Each account has a list of its own and sees everybody's after it: the designs
// saved signed out, or before accounts were told apart (lib/deviceOwner.ts).
// Saving a changed version of one of those makes it that account's.

const KEY = 'unisim.qr.designs.v1'
// There is no fixed limit on how many designs are kept: the limit is the storage
// itself (about 5 million characters, shared by everything on this origin). A
// save has to leave this much of it free, because the design being edited is
// written to the same storage on every change, centre logo included, and those
// writes fail once the list has used the last of the room.
const HEADROOM = 500_000

export interface LocalDesign {
  id: string
  name: string
  /** The full design — restored verbatim, including any uploaded centre logo. */
  config: QrConfig
  /** Small PNG data URL rendered at save time, shown in the gallery. */
  thumbnail: string
  createdAt: string // ISO
  /** The "What's it for?" choice and its fields, so a Wi-Fi or contact code
   *  reopens in its own form. Absent on designs saved before these were kept. */
  contentKind?: ContentKind
  contentFields?: Record<string, string>
  /** The account whose list it is in. Not stored: the list says it. Absent = everybody's. */
  owner?: string
}

type Who = string | null
const me = (): Who => deviceOwner() ?? null

/** What whoever is here sees. */
export function loadLocalDesigns(): LocalDesign[] {
  const who = me()
  return [...(who ? loadList(who) : []), ...loadList(null)]
}

function loadList(who: Who): LocalDesign[] {
  try {
    const raw = localStorage.getItem(accountKey(KEY, who))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    // Merge each stored config over the current defaults rather than trusting it
    // whole. Designs saved before a field existed come back missing it, and the
    // renderer looks `frameShape` up in a table — an undefined there is NaN
    // geometry and a blank code, not a cosmetic difference.
    return (parsed as LocalDesign[]).map((d) => ({
      ...d,
      config: { ...DEFAULT_CONFIG, ...d.config },
      ...(who ? { owner: who } : {})
    }))
  } catch {
    return []
  }
}

/** Write the whole list, or leave what is stored exactly as it was and throw.
 *  Never shortens the list to make it fit: a design only goes when it is removed. */
function persist(list: LocalDesign[], who: Who): void {
  localStorage.setItem(accountKey(KEY, who), stored(list))
}

const stored = (list: LocalDesign[]): string => JSON.stringify(list.map((d) => ({ ...d, owner: undefined })))

function isQuotaError(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED'
}

// A short device-local id — no crypto identity needed, just a list key.
function makeId(): string {
  return `qr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export interface SaveDesignInput {
  name: string
  config: QrConfig
  thumbnail: string
  contentKind?: ContentKind
  contentFields?: Record<string, string>
}

export interface SaveDesignResult {
  /** False when there was no room for the design. Nothing stored has changed. */
  ok: boolean
  /** The designs that are stored now. */
  designs: LocalDesign[]
}

// Save (or, if a design with the same encoded data + name already exists, update
// it in place and move it to the front) so re-saving a tweak doesn't pile up
// near-duplicates of the same code. When there is no room the stored list is left
// untouched and the result says so.
export function saveLocalDesign(input: SaveDesignInput): SaveDesignResult {
  const existing = loadLocalDesigns()
  const name = input.name.trim()
  // Their own first: loadLocalDesigns lists those before everybody's.
  const dupe = existing.find((d) => d.config.data === input.config.data && d.name === name)
  const entry: LocalDesign = dupe
    ? { ...dupe, ...input, name }
    : {
        ...input,
        id: makeId(),
        name,
        createdAt: new Date().toISOString(),
      }
  // Saved again with nothing changed, one of everybody's stays everybody's.
  const who = dupe && !dupe.owner && sameness(dupe) === sameness(entry) ? null : me()
  const list = [entry, ...loadList(who).filter((d) => d.id !== entry.id)]
  if (!persistWithRoom(list, who)) return { ok: false, designs: existing }
  // In its new list first, then out of the old one.
  if (who && dupe && !dupe.owner) persist(loadList(null).filter((d) => d.id !== entry.id), null)
  return { ok: true, designs: loadLocalDesigns() }
}

/**
 * Somebody signed in with a code on the screen that they made signed out: the
 * one their account was editing goes in its list before it is written over.
 * Nothing to do for the app's own address, or a code already saved. False when
 * there was no room.
 */
export function setDesignAside(config: QrConfig, contentKind?: ContentKind, contentFields?: Record<string, string>): boolean {
  if (!config.data.trim() || (config.data === DEFAULT_CONFIG.data && !config.logoDataUrl)) return true
  if (loadLocalDesigns().some((d) => d.config.data === config.data && d.config.logoDataUrl === config.logoDataUrl)) return true
  const entry: LocalDesign = {
    id: makeId(),
    name: qrDisplayName(config),
    config,
    thumbnail: '',
    createdAt: new Date().toISOString(),
    ...(contentKind ? { contentKind, contentFields: contentFields ?? {} } : {}),
  }
  return persistWithRoom([entry, ...loadList(me())], me())
}

/** Store a longer list, or change nothing and answer false when it won't fit. */
function persistWithRoom(designs: LocalDesign[], who: Who): boolean {
  try {
    // Spaces after the JSON are ignored when it is read back, so this first write
    // only succeeds if the list fits with the headroom to spare. The second one
    // hands the headroom back.
    localStorage.setItem(accountKey(KEY, who), stored(designs) + ' '.repeat(HEADROOM))
    persist(designs, who)
    return true
  } catch (err) {
    if (isQuotaError(err)) return false
    throw err
  }
}

/** Add the designs from a backup file. All of them or none: when they do not
 *  fit, the stored list is left as it was. */
export function restoreLocalDesigns(
  incoming: LocalDesign[],
): SaveDesignResult & { added: number; skipped: number } {
  const existing = loadLocalDesigns()
  const { designs, added, skipped } = mergeDesigns(existing, incoming, makeId)
  if (added > 0) {
    // The new ones come after everything there, and go in the list of whoever is here.
    const list = [...loadList(me()), ...designs.slice(existing.length)]
    if (!persistWithRoom(list, me())) return { ok: false, designs: existing, added: 0, skipped }
  }
  return { ok: true, designs: loadLocalDesigns(), added, skipped }
}

export function removeLocalDesign(id: string): LocalDesign[] {
  return removeLocalDesigns([id])
}

/** Remove several saved designs at once (the list's "Delete selected"). */
export function removeLocalDesigns(ids: readonly string[]): LocalDesign[] {
  const gone = new Set(ids)
  for (const who of new Set([me(), null])) {
    const list = loadList(who)
    const left = list.filter((d) => !gone.has(d.id))
    if (left.length < list.length) persist(left, who)
  }
  return loadLocalDesigns()
}
