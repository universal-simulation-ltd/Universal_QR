import { DEFAULT_CONFIG, type QrConfig } from '@unisim/qr'
import type { ContentKind } from '../stores/qrStore'
import { mergeDesigns } from './designFile.ts'

// ── Saved-on-this-device QR designs ──────────────────────────────────────────
// A free, no-account way to keep the QR codes you design in this browser and
// reopen them later. We store the whole QrConfig (which already carries any
// uploaded centre logo as a data URI) plus a small rendered thumbnail for the
// gallery. Nothing leaves the device — the cloud counterpart is a Universal ID
// sign-in link, since Universal QR itself never talks to a backend.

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
}

export function loadLocalDesigns(): LocalDesign[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    // Merge each stored config over the current defaults rather than trusting it
    // whole. Designs saved before a field existed come back missing it, and the
    // renderer looks `frameShape` up in a table — an undefined there is NaN
    // geometry and a blank code, not a cosmetic difference.
    return (parsed as LocalDesign[]).map((d) => ({
      ...d,
      config: { ...DEFAULT_CONFIG, ...d.config }
    }))
  } catch {
    return []
  }
}

/** Write the whole list, or leave what is stored exactly as it was and throw.
 *  Never shortens the list to make it fit: a design only goes when it is removed. */
function persist(list: LocalDesign[]): void {
  localStorage.setItem(KEY, JSON.stringify(list))
}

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
  const dupeIdx = existing.findIndex(
    (d) => d.config.data === input.config.data && d.name === name,
  )
  const entry: LocalDesign =
    dupeIdx >= 0
      ? { ...existing[dupeIdx], ...input, name }
      : {
          ...input,
          id: makeId(),
          name,
          createdAt: new Date().toISOString(),
        }
  const rest = existing.filter((_, i) => i !== dupeIdx)
  const designs = [entry, ...rest]
  return persistWithRoom(designs) ? { ok: true, designs } : { ok: false, designs: existing }
}

/** Store a longer list, or change nothing and answer false when it won't fit. */
function persistWithRoom(designs: LocalDesign[]): boolean {
  try {
    // Spaces after the JSON are ignored when it is read back, so this first write
    // only succeeds if the list fits with the headroom to spare. The second one
    // hands the headroom back.
    localStorage.setItem(KEY, JSON.stringify(designs) + ' '.repeat(HEADROOM))
    persist(designs)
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
  if (added > 0 && !persistWithRoom(designs)) return { ok: false, designs: existing, added: 0, skipped }
  return { ok: true, designs, added, skipped }
}

export function removeLocalDesign(id: string): LocalDesign[] {
  return removeLocalDesigns([id])
}

/** Remove several saved designs at once (the list's "Delete selected"). */
export function removeLocalDesigns(ids: readonly string[]): LocalDesign[] {
  const gone = new Set(ids)
  const designs = loadLocalDesigns().filter((d) => !gone.has(d.id))
  persist(designs)
  return designs
}
