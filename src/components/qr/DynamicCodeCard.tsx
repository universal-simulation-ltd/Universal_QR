import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { SelectCheckbox, useRevealOnOpen, useUniversal, buttonClass } from '@unisim/sdk'
import { type QrDesign } from '@unisim/qr'
import QrCanvas from './QrCanvas'
import { downloadQr, fileStem } from '../../lib/download'
import { saveBlob } from '@unisim/media/save'
import { EXPORT_DAYS, scanCsv } from '../../lib/scanExport'
import EnlargeModal, { placeholderFromPreview, prewarmEnlarged } from './EnlargeModal'
import BrandingControls from './BrandingControls'
import {
  dynamicQrConfig,
  getDailyScans,
  logoModeOf,
  redirectUrl,
  setDynamicDesign,
  setDynamicTarget,
  targetLabel,
  type DailyScan,
  type DynamicCode,
} from '../../lib/dynamicCodes'
import { intlLocale, useT } from '../../i18n'

// One saved dynamic code: its live QR (encoding the hosted redirect), the
// current destination (editable in place), its own branding (editable in
// place), and scan analytics. Deleting is handled by the parent so it can
// refund the token + refresh the list.
export default function DynamicCodeCard({
  code,
  studioBrand,
  orgIcon,
  busy,
  onChanged,
  onDelete,
  selected,
  onToggleSelect,
}: {
  code: DynamicCode
  /** The Dynamic tab's "branding for new codes". Two jobs, neither of which is
   *  skinning this card by default: it draws codes created BEFORE designs were
   *  saved (they have none of their own), and it is what "Match branding for new
   *  codes" copies in. */
  studioBrand?: QrDesign
  /** The organisation's 1:1 mark as a data URI, for the editor's Org icon chip. */
  orgIcon: string | null
  busy: boolean
  onChanged: () => void
  onDelete: (code: DynamicCode) => void
  /** Ticked for Delete selected (the list's SelectionBar). */
  selected: boolean
  onToggleSelect: () => void
}) {
  const t = useT()
  const { supabase } = useUniversal()
  const config = useMemo(() => dynamicQrConfig(code, studioBrand), [code, studioBrand])

  const [editing, setEditing] = useState(false)
  // The editor replaces its "Change destination" link, so it scrolls itself on screen.
  const editorRef = useRevealOnOpen()
  const [draftUrl, setDraftUrl] = useState(code.target_url)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [daily, setDaily] = useState<DailyScan[] | null>(null)
  const [enlarged, setEnlarged] = useState(false)
  const [placeholder, setPlaceholder] = useState<string | null>(null)
  // The button wraps the <QrCanvas>, so it is the handle on the canvas that
  // is already painted — see `placeholderFromPreview`.
  const previewRef = useRef<HTMLButtonElement>(null)

  // Branding editor — a draft of THIS code's design, saved only on Save.
  const [brandOpen, setBrandOpen] = useState(false)
  const brandPanelId = useId()
  const [draft, setDraft] = useState<QrDesign>(config)
  const [savingBrand, setSavingBrand] = useState(false)
  const [brandError, setBrandError] = useState<string | null>(null)

  const link = redirectUrl(code.code)

  // Pull the 30-day scan history for the sparkline.
  useEffect(() => {
    let alive = true
    getDailyScans(supabase, code.id, 30)
      .then((rows) => { if (alive) setDaily(rows) })
      .catch(() => { if (alive) setDaily([]) })
    return () => { alive = false }
  }, [supabase, code.id, code.scan_count])

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch { /* clipboard blocked — the link is visible to copy manually */ }
  }

  const [exporting, setExporting] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)
  async function onExportScans() {
    if (exporting) return
    setExporting(true)
    setExportFailed(false)
    try {
      const rows = await getDailyScans(supabase, code.id, EXPORT_DAYS)
      const csv = scanCsv(
        {
          day: t('dynamic.csv_day'),
          scans: t('dynamic.csv_scans'),
          name: t('dynamic.csv_name'),
          link: t('dynamic.csv_link'),
          destination: t('dynamic.csv_destination'),
        },
        { name: code.name?.trim() ?? '', link, destination: code.target_url },
        rows,
      )
      saveBlob(new Blob([csv], { type: 'text/csv' }), `${fileStem(config.name)}-scans.csv`)
    } catch (err) {
      console.error(err)
      setExportFailed(true)
    } finally {
      setExporting(false)
    }
  }

  async function onSave() {
    if (!draftUrl.trim() || saving) return
    setSaving(true)
    setError(null)
    const res = await setDynamicTarget(supabase, code.id, draftUrl)
    setSaving(false)
    if (!res.ok) {
      setError(res.error ?? t('dynamic.error_could_not_update_destination'))
      return
    }
    setEditing(false)
    onChanged()
  }

  /** Open the branding editor on THIS code's current look. Seeded fresh each
   *  time rather than kept in state, so a cancelled edit — or a change made on
   *  another device between openings — never leaves a stale draft behind. */
  function openBranding() {
    setDraft(config)
    setBrandError(null)
    setBrandOpen(true)
  }

  async function onSaveBranding() {
    if (savingBrand) return
    setSavingBrand(true)
    setBrandError(null)
    const res = await setDynamicDesign(supabase, code.id, draft)
    setSavingBrand(false)
    if (!res.ok) {
      setBrandError(res.error ?? t('dynamic.error_could_not_save_branding'))
      return
    }
    setBrandOpen(false)
    onChanged()
  }

  return (
    // One dynamic code is a record carrying values (where it goes, how often
    // it is scanned): the suite's Key box (BRANDING.md → Boxes, C), its tab
    // neutral and naming what the record is.
    <li className="u-box u-box--key bg-white px-4 pb-4 pt-6 shadow-sm dark:bg-slate-900">
      <span className="u-box__key">{t('dynamic.card_key')}</span>
      <div className="flex flex-col gap-4 sm:flex-row">
        {/* Live QR of the redirect — click to enlarge for scanning */}
        <div className="shrink-0 self-center sm:self-start">
          <button
            type="button"
            ref={previewRef}
            // Same two-step as the studio preview: start the enlarged render on
            // the press, and open showing a snapshot of what is already drawn.
            onPointerDown={() => prewarmEnlarged(config)}
            onClick={() => {
              setPlaceholder(placeholderFromPreview(previewRef.current))
              setEnlarged(true)
            }}
            // The code in frame: a small Viewfinder box (BRANDING.md → Boxes,
            // D), its leading corner lit, round a white plate of its own.
            className="group u-box u-box--frame u-box--row w-28 cursor-zoom-in rounded-lg bg-transparent p-1"
            title={t('dynamic.tap_to_enlarge')}
            aria-label={t('dynamic.enlarge_label', { target: targetLabel(code.target_url) })}
          >
            <span className="block rounded-lg border border-slate-200 bg-white p-1.5 transition-colors group-hover:border-orange-300 dark:border-slate-700">
              <QrCanvas
                config={config}
                size={256}
                margin={8}
                label={t('dynamic.qr_label', { target: targetLabel(code.target_url) })}
                className="leading-[0]"
              />
            </span>
          </button>
          <div className="mt-2 flex justify-center gap-2">
            <button type="button" onClick={() => downloadQr({ ...config, size: 1024 }, 'png')} className="text-[11px] font-semibold text-slate-500 hover:text-orange-700 dark:text-slate-400 dark:hover:text-orange-400">PNG</button>
            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
            <button type="button" onClick={() => downloadQr({ ...config, size: 1024 }, 'svg')} className="text-[11px] font-semibold text-slate-500 hover:text-orange-700 dark:text-slate-400 dark:hover:text-orange-400">SVG</button>
          </div>
          <div className="mt-1 text-center">
            <button
              type="button"
              onClick={() => (brandOpen ? setBrandOpen(false) : openBranding())}
              aria-expanded={brandOpen}
              aria-controls={brandPanelId}
              className="text-[11px] font-semibold text-orange-700 hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300"
            >
              {brandOpen ? t('dynamic.close_branding') : t('dynamic.edit_branding')}
            </button>
          </div>
        </div>

        {/* Details */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <SelectCheckbox
              checked={selected}
              onChange={onToggleSelect}
              label={t('studio.select_aria', { name: code.name?.trim() || targetLabel(code.target_url) })}
              className="mt-0.5"
            />
            <div className="min-w-0 flex-1">
              <h3 className="truncate font-semibold text-slate-900 dark:text-slate-100">{code.name?.trim() || targetLabel(code.target_url)}</h3>
              <div className="mt-0.5 flex items-center gap-1.5">
                <code className="truncate text-xs text-slate-500 dark:text-slate-400" title={link}>{link.replace(/^https:\/\//, '')}</code>
                <button
                  type="button"
                  onClick={onCopy}
                  className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  aria-label={t('dynamic.copy_link_label')}
                >
                  {copied ? '✓' : t('dynamic.copy')}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onDelete(code)}
              disabled={busy}
              className={`${buttonClass('quiet', 'sm')} shrink-0`}
              title={t('dynamic.delete_title')}
            >
              {t('dynamic.delete')}
            </button>
          </div>

          {/* Destination — editable in place */}
          <div className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('dynamic.redirects_to')}</span>
              {!editing && (
                <button type="button" onClick={() => { setDraftUrl(code.target_url); setEditing(true) }} className="text-xs font-semibold text-orange-700 hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300">
                  {t('dynamic.change_destination')}
                </button>
              )}
            </div>
            {editing ? (
              <div ref={editorRef} className="mt-2 space-y-2">
                <input
                  type="url"
                  inputMode="url"
                  value={draftUrl}
                  onChange={(e) => setDraftUrl(e.target.value)}
                  placeholder="https://example.com/new-page"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/40 dark:bg-slate-950 dark:border-slate-700 dark:text-slate-100"
                />
                <div className="flex gap-2">
                  <button type="button" onClick={onSave} disabled={saving || !draftUrl.trim()} className={buttonClass('primary', 'sm')}>
                    {saving ? t('dynamic.saving') : t('dynamic.save_destination')}
                  </button>
                  <button type="button" onClick={() => { setEditing(false); setError(null) }} className={buttonClass('quiet', 'sm')}>{t('dynamic.cancel')}</button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{t('dynamic.destination_hint')}</p>
              </div>
            ) : (
              <a href={code.target_url} target="_blank" rel="noreferrer" className="mt-1 block truncate text-sm text-slate-700 underline-offset-2 hover:text-orange-700 hover:underline dark:text-slate-300 dark:hover:text-orange-400" title={code.target_url}>
                {code.target_url}
              </a>
            )}
            {error && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          </div>

          {/* Analytics */}
          <div className="mt-3 flex items-center gap-4">
            <div>
              <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{code.scan_count.toLocaleString(intlLocale(t.lang))}</div>
              <div className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('dynamic.total_scans')}</div>
            </div>
            <Sparkline daily={daily} />
            <div className="ml-auto text-right text-[11px] text-slate-500 dark:text-slate-400">
              {code.last_scan_at
                ? <>{t('dynamic.last_scan')}<br /><span className="text-slate-600 dark:text-slate-300">{new Date(code.last_scan_at).toLocaleString(intlLocale(t.lang))}</span></>
                : t('dynamic.no_scans_yet')}
            </div>
          </div>
          {code.scan_count > 0 && (
            <div className="mt-2">
              <button type="button" onClick={onExportScans} disabled={exporting} className={buttonClass('quiet', 'sm')} title={t('dynamic.export_scans_title')}>
                {t('dynamic.export_scans')}
              </button>
              {exportFailed && <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">{t('dynamic.export_scans_failed')}</p>}
            </div>
          )}
        </div>
      </div>

      {/* Branding — this code's own, edited in place */}
      {brandOpen && (
        <div id={brandPanelId} className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {code.design
                ? t('dynamic.brand_own_hint')
                : t('dynamic.brand_legacy_hint')}
            </p>
            {studioBrand && (
              <button
                type="button"
                onClick={() => setDraft({ ...studioBrand, data: config.data, name: config.name })}
                className="text-[11px] font-semibold text-slate-500 hover:text-orange-700 dark:text-slate-400 dark:hover:text-orange-400"
              >
                {t('dynamic.match_branding')}
              </button>
            )}
          </div>

          <BrandingControls
            config={draft}
            onPatch={(patch) => setDraft((d) => ({ ...d, ...patch }))}
            previewData={config.data}
            previewCaption={t('dynamic.brand_preview_caption', { target: targetLabel(code.target_url) })}
            previewLabel={t('dynamic.brand_preview_label', { name: code.name?.trim() || targetLabel(code.target_url) })}
            logo={{
              mode: logoModeOf(draft, orgIcon),
              orgIconAvailable: !!orgIcon,
              onMode: (mode) =>
                setDraft((d) =>
                  mode === 'org'
                    // No org mark? "Org icon" means the UNI·SIM mark fills the
                    // centre — the same fallback the new-code panel applies.
                    ? { ...d, logoDataUrl: orgIcon, unisimMark: !orgIcon }
                    : { ...d, logoDataUrl: null, unisimMark: false },
                ),
              onUpload: (logo) => setDraft((d) => ({ ...d, logoDataUrl: logo, unisimMark: false })),
            }}
          />

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSaveBranding}
              disabled={savingBrand}
              className={buttonClass('primary', 'sm')}
            >
              {savingBrand ? t('dynamic.saving') : t('dynamic.save_branding')}
            </button>
            <button type="button" onClick={() => { setBrandOpen(false); setBrandError(null) }} className={buttonClass('quiet', 'sm')}>{t('dynamic.cancel')}</button>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t('dynamic.brand_save_hint')}
            </p>
          </div>
          {brandError && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{brandError}</p>}
        </div>
      )}

      {enlarged && (
        <EnlargeModal config={config} placeholder={placeholder} onClose={() => setEnlarged(false)} />
      )}
    </li>
  )
}

// A tiny 30-day bar sparkline built from the daily view. Zero-fills missing
// days so the shape reads as a real timeline, not just the days with traffic.
function Sparkline({ daily }: { daily: DailyScan[] | null }) {
  const t = useT()
  const bars = useMemo(() => {
    const byDay = new Map((daily ?? []).map((d) => [d.day, d.scans]))
    const out: number[] = []
    for (let i = 29; i >= 0; i--) {
      const key = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10)
      out.push(byDay.get(key) ?? 0)
    }
    return out
  }, [daily])

  if (daily === null) return <div className="h-8 flex-1" aria-hidden="true" />
  const max = Math.max(1, ...bars)
  return (
    <div className="flex h-8 flex-1 items-end gap-px" aria-label={t('dynamic.scans_chart_label')} role="img">
      {bars.map((v, i) => (
        <div
          key={i}
          className={`flex-1 rounded-sm ${v > 0 ? 'bg-orange-400' : 'bg-slate-100 dark:bg-slate-800'}`}
          style={{ height: `${Math.max(v > 0 ? 12 : 6, (v / max) * 100)}%` }}
          title={t.plural('dynamic.scans', v)}
        />
      ))}
    </div>
  )
}
