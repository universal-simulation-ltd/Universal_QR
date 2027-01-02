// The backup file for "Save to this device": writing it, and reading one back.
//
// A restored file is treated as somebody else's input. Only known settings of
// the right kind are taken, and pictures only as embedded data, because a
// design's colours and logo are written straight into exported SVG files and an
// address in them would be fetched.
import {
  CORNER_DOT_TYPES,
  CORNER_SQUARE_TYPES,
  DECOR_STYLES,
  DEFAULT_CONFIG,
  DOT_TYPES,
  FRAME_SHAPES,
  STAR_PLACEMENTS,
  type QrConfig,
} from '@unisim/qr'
import type { LocalDesign } from './localDesigns'

const APP = 'universal-qr'
const KIND = 'designs'

export function backupText(designs: LocalDesign[], now = new Date()): string {
  return JSON.stringify({ app: APP, type: KIND, version: 1, exportedAt: now.toISOString(), designs })
}

const PICTURE = /^data:image\/[\w.+-]+;base64,[A-Za-z0-9+/=]+$/
const COLOUR = /^(#[0-9a-f]{3,8}|transparent)$/i

const CHOICES: Partial<Record<keyof QrConfig, readonly string[]>> = {
  ecLevel: ['L', 'M', 'Q', 'H'],
  dotType: DOT_TYPES.map((o) => o.value),
  cornerSquareType: CORNER_SQUARE_TYPES.map((o) => o.value),
  cornerDotType: CORNER_DOT_TYPES.map((o) => o.value),
  frameShape: FRAME_SHAPES.map((o) => o.value),
  decorStyle: DECOR_STYLES.map((o) => o.value),
  starPlacement: STAR_PLACEMENTS.map((o) => o.value),
}

const RANGES: Partial<Record<keyof QrConfig, readonly [number, number]>> = {
  size: [64, 2048],
  margin: [0, 256],
  gradientRotation: [0, 360],
  logoSize: [0.05, 0.6],
  logoMargin: [0, 100],
}

const COLOURS: readonly (keyof QrConfig)[] = ['fgColor', 'bgColor', 'gradientColor', 'cornerColor', 'starColor', 'decorColor']

const KINDS = ['text', 'wifi', 'vcard', 'email', 'phone', 'sms', 'geo', 'event'] as const

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

/** A stored config: every setting that is the right kind of value, the rest
 *  from the defaults. */
function readConfig(raw: Record<string, unknown>): QrConfig {
  const out: Record<string, unknown> = { ...DEFAULT_CONFIG }
  for (const key of Object.keys(DEFAULT_CONFIG) as (keyof QrConfig)[]) {
    const v = raw[key]
    if (key === 'logoDataUrl') {
      if (typeof v === 'string' && PICTURE.test(v)) out[key] = v
      continue
    }
    if (typeof v !== typeof DEFAULT_CONFIG[key]) continue
    if (CHOICES[key] && !CHOICES[key].includes(v as string)) continue
    if (COLOURS.includes(key) && !COLOUR.test(v as string)) continue
    const range = RANGES[key]
    out[key] = range ? Math.min(range[1], Math.max(range[0], v as number)) : v
  }
  return out as unknown as QrConfig
}

function readDesign(raw: unknown): LocalDesign | null {
  if (!isRecord(raw) || !isRecord(raw.config)) return null
  const data = raw.config.data
  if (typeof data !== 'string' || !data.trim()) return null
  const design: LocalDesign = {
    id: typeof raw.id === 'string' && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : '',
    name: typeof raw.name === 'string' ? raw.name.slice(0, 200) : '',
    config: readConfig(raw.config),
    thumbnail: typeof raw.thumbnail === 'string' && PICTURE.test(raw.thumbnail) ? raw.thumbnail : '',
    createdAt:
      typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
        ? raw.createdAt
        : new Date().toISOString(),
  }
  const kind = KINDS.find((k) => k === raw.contentKind)
  if (kind) design.contentKind = kind
  if (isRecord(raw.contentFields)) {
    design.contentFields = Object.fromEntries(
      Object.entries(raw.contentFields).filter((e): e is [string, string] => typeof e[1] === 'string'),
    )
  }
  return design
}

/** The designs in a backup file, or null when the file is not one. Entries
 *  that hold no code are left out and counted. */
export function readBackup(text: string): { designs: LocalDesign[]; unreadable: number } | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text.replace(/^\ufeff/, ''))
  } catch {
    return null
  }
  if (!isRecord(parsed) || parsed.app !== APP || parsed.type !== KIND || !Array.isArray(parsed.designs)) return null
  const designs = parsed.designs.map(readDesign).filter((d): d is LocalDesign => d !== null)
  return { designs, unreadable: parsed.designs.length - designs.length }
}

/** What makes two saved designs the same one: the name and every setting. */
export function sameness(d: LocalDesign): string {
  const config = { ...DEFAULT_CONFIG, ...d.config }
  return JSON.stringify([d.name, ...Object.keys(DEFAULT_CONFIG).map((k) => config[k as keyof QrConfig])])
}

/** The saved list with the file's designs added after it. Nothing already saved
 *  is changed or replaced; a design that is already there is skipped. */
export function mergeDesigns(
  existing: LocalDesign[],
  incoming: LocalDesign[],
  makeId: () => string,
): { designs: LocalDesign[]; added: number; skipped: number } {
  const have = new Set(existing.map(sameness))
  const ids = new Set(existing.map((d) => d.id))
  const designs = [...existing]
  let added = 0
  for (const d of incoming) {
    const key = sameness(d)
    if (have.has(key)) continue
    have.add(key)
    const id = d.id && !ids.has(d.id) ? d.id : makeId()
    ids.add(id)
    designs.push({ ...d, id })
    added++
  }
  return { designs, added, skipped: incoming.length - added }
}
