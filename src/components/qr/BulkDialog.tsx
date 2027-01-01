import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChipGroup, ChipToggle, usePhoneLayer, buttonClass } from '@unisim/sdk'
import { saveBlob } from '@unisim/media/save'
import { useQrStore } from '../../stores/qrStore'
import { makeBulkZip, type BulkFormat, type BulkResult } from '../../lib/bulk'
import { BULK_LIMIT, bulkRows, decodeText, guessColumns, hasHeadings, parseTable } from '../../lib/spreadsheet'
import { useT } from '../../i18n'

// "Many codes from a spreadsheet": one code per row, in the design on screen,
// saved together as a ZIP. The file is read on this device and never uploaded.
export default function BulkDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const config = useQrStore((s) => s.config)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Null means "as guessed"; a choice is forgotten when the rows change.
  const [headings, setHeadings] = useState<boolean | null>(null)
  const [content, setContent] = useState<number | null>(null)
  const [name, setName] = useState<number | 'none' | null>(null)
  const [format, setFormat] = useState<BulkFormat>('png')
  const [done, setDone] = useState<number | null>(null)
  const [result, setResult] = useState<BulkResult | null>(null)
  const stop = useRef(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const table = useMemo(() => parseTable(text), [text])
  const width = Math.max(0, ...table.map((r) => r.length))
  const skipFirst = headings ?? hasHeadings(table)
  const guess = useMemo(() => guessColumns(skipFirst ? table.slice(1) : table), [table, skipFirst])
  const contentColumn = content ?? guess.content
  const nameColumn = name === 'none' ? null : (name ?? (guess.name === contentColumn ? null : guess.name))
  const rows = bulkRows(table, { content: contentColumn, name: nameColumn }, skipFirst)
  const busy = done !== null
  const tooMany = rows.length > BULK_LIMIT

  // Leaving the dialog, however it happens, stops the work.
  useEffect(() => {
    stop.current = false
    return () => {
      stop.current = true
    }
  }, [])

  // Back closes it, as Escape does (one history entry while it is open).
  usePhoneLayer('sheet', onClose)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  function setRows(next: string) {
    setText(next)
    setHeadings(null)
    setContent(null)
    setName(null)
    setResult(null)
    setError(null)
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    if (/\.(xlsx?|numbers|ods)$/i.test(file.name)) {
      setRows('')
      setError(t('studio.bulk_xlsx'))
      return
    }
    try {
      setRows(decodeText(new Uint8Array(await file.arrayBuffer())))
    } catch (err) {
      console.error(err)
      setError(t('studio.bulk_file_error'))
    }
  }

  async function onMake() {
    if (busy || rows.length === 0 || tooMany) return
    stop.current = false
    setResult(null)
    setError(null)
    setDone(0)
    try {
      const made = await makeBulkZip(config, rows, format, setDone, () => stop.current)
      if (!stop.current) setResult(made)
    } catch (err) {
      console.error(err)
      setError(t('studio.export_failed', { message: (err as Error).message }))
    } finally {
      setDone(null)
    }
  }

  const columnLabel = (c: number) => (skipFirst && table[0]?.[c]) || t('studio.bulk_column', { n: c + 1 })
  const columns = Array.from({ length: width }, (_, c) => c)
  const heading = 'mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'

  return createPortal(
    // z-[1100]: above the suite's nav bar, as the save dialog is.
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-900/50 dark:bg-black/60 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('studio.bulk_title')}
        className="flex max-h-[min(100%,100svh)] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-xl dark:bg-slate-900 dark:ring-1 dark:ring-slate-700"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('studio.bulk_title')}</h2>
          <button type="button" onClick={onClose} aria-label={t('studio.close')} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /></svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
          <p className="text-sm text-slate-600 dark:text-slate-300">{t('studio.bulk_hint')}</p>

          <fieldset disabled={busy} className="min-w-0 space-y-4">
            <div className="space-y-2">
              <button type="button" onClick={() => fileRef.current?.click()} className={buttonClass()}>
                {t('studio.bulk_choose_file')}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values"
                hidden
                onChange={(e) => {
                  void onFile(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                {t('studio.bulk_paste_label')}
                <textarea
                  value={text}
                  onChange={(e) => setRows(e.target.value)}
                  rows={4}
                  wrap="off"
                  spellCheck={false}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-base sm:text-xs text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/40 dark:bg-slate-950 dark:border-slate-700 dark:text-slate-100"
                />
              </label>
            </div>

            {table.length > 1 && (
              <ChipGroup role="radiogroup" aria-label={t('studio.bulk_first_row')}>
                <span className="self-center text-sm text-slate-600 dark:text-slate-300">{t('studio.bulk_first_row')}</span>
                <ChipToggle role="radio" selected={skipFirst} onClick={() => setHeadings(true)}>{t('studio.bulk_headings')}</ChipToggle>
                <ChipToggle role="radio" selected={!skipFirst} onClick={() => setHeadings(false)}>{t('studio.bulk_a_code')}</ChipToggle>
              </ChipGroup>
            )}

            {width > 1 && (
              <>
                <div>
                  <p className={heading}>{t('studio.bulk_content_column')}</p>
                  <ChipGroup role="radiogroup" aria-label={t('studio.bulk_content_column')}>
                    {columns.map((c) => (
                      <ChipToggle key={c} role="radio" selected={c === contentColumn} onClick={() => { setContent(c); setResult(null) }}>
                        {columnLabel(c)}
                      </ChipToggle>
                    ))}
                  </ChipGroup>
                </div>
                <div>
                  <p className={heading}>{t('studio.bulk_name_column')}</p>
                  <ChipGroup role="radiogroup" aria-label={t('studio.bulk_name_column')}>
                    {columns.filter((c) => c !== contentColumn).map((c) => (
                      <ChipToggle key={c} role="radio" selected={c === nameColumn} onClick={() => { setName(c); setResult(null) }}>
                        {columnLabel(c)}
                      </ChipToggle>
                    ))}
                    <ChipToggle role="radio" selected={nameColumn === null} onClick={() => { setName('none'); setResult(null) }}>
                      {t('studio.bulk_no_name')}
                    </ChipToggle>
                  </ChipGroup>
                </div>
              </>
            )}

            {rows.length > 0 && (
              <ul data-testid="bulk-preview" className="space-y-1">
                {rows.slice(0, 3).map((r) => (
                  <li key={r.row} className="flex gap-2 text-xs text-slate-500 dark:text-slate-400">
                    {r.name && <span className="max-w-[40%] shrink-0 truncate font-medium text-slate-700 dark:text-slate-200">{r.name}</span>}
                    <span className="min-w-0 truncate">{r.data}</span>
                  </li>
                ))}
                {rows.length > 3 && <li className="text-xs text-slate-500 dark:text-slate-400">…</li>}
              </ul>
            )}

            <ChipGroup role="radiogroup" aria-label={t('studio.bulk_format')}>
              <span className="self-center text-sm text-slate-600 dark:text-slate-300">{t('studio.bulk_format')}</span>
              {(['png', 'svg'] as const).map((f) => (
                <ChipToggle key={f} role="radio" selected={format === f} onClick={() => { setFormat(f); setResult(null) }}>
                  {f.toUpperCase()}
                </ChipToggle>
              ))}
            </ChipGroup>
          </fieldset>

          {table.length > 0 && rows.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('studio.bulk_nothing')}</p>
          )}
          {tooMany && (
            <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{t('studio.bulk_too_many', { limit: BULK_LIMIT })}</p>
          )}
          {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

          {busy ? (
            <div className="flex items-center justify-between gap-3">
              <p role="status" className="text-sm text-slate-600 dark:text-slate-300">
                {t('studio.bulk_making', { done: done ?? 0, total: rows.length })}
              </p>
              <button type="button" onClick={() => { stop.current = true }} className={buttonClass('quiet', 'sm')}>
                {t('studio.bulk_cancel')}
              </button>
            </div>
          ) : result ? (
            <div role="status" data-testid="bulk-result" className="space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{t.plural('studio.bulk_done', result.made)}</p>
              {result.failed.length > 0 && (
                <p className="text-sm text-rose-600 dark:text-rose-400">{t('studio.bulk_failed', { rows: result.failed.join(', ') })}</p>
              )}
              {result.unread.length > 0 && (
                <p className="text-sm text-amber-800 dark:text-amber-200">{t('studio.bulk_unread', { rows: result.unread.join(', ') })}</p>
              )}
              {result.zip && (
                <button type="button" onClick={() => saveBlob(result.zip!, 'qr-codes.zip')} className={`${buttonClass('primary')} w-full`}>
                  {t('studio.bulk_save_zip')}
                </button>
              )}
            </div>
          ) : (
            <button type="button" onClick={onMake} disabled={rows.length === 0 || tooMany} className={`${buttonClass('primary')} w-full`}>
              {t.plural('studio.bulk_make', rows.length)}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
