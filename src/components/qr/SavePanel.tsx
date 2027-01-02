import { useEffect, useRef, useState } from 'react'
import { Chip, SelectCheckbox, SelectionBar, buttonClass, useSelection } from '@unisim/sdk'
import { useQrStore } from '../../stores/qrStore'
import { qrDisplayName } from '@unisim/qr'
import { renderThumbnailDataUrl } from '../../lib/download'
import {
  loadLocalDesigns,
  saveLocalDesign,
  removeLocalDesigns,
  restoreLocalDesigns,
  type LocalDesign,
} from '../../lib/localDesigns'
import { deviceOwnerKnown, onDeviceOwner } from '../../lib/deviceOwner'
import { backupText, readBackup } from '../../lib/designFile'
import { saveBlob } from '@unisim/media/save'
import { useT } from '../../i18n'

// Free, no-account "Save to this device" — keep the QR codes you design in this
// browser and reopen them later. Cross-device / online save lives in the same
// backup dialog under the Universal ID sign-in.
export default function SavePanel() {
  const t = useT()
  const config = useQrStore((s) => s.config)
  const applyPatch = useQrStore((s) => s.applyPatch)
  const setMode = useQrStore((s) => s.setMode)
  const setContent = useQrStore((s) => s.setContent)
  const setCodeType = useQrStore((s) => s.setCodeType)

  const [saved, setSaved] = useState<LocalDesign[]>([])
  const [busy, setBusy] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [restored, setRestored] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const hasData = config.data.trim().length > 0
  // Tick boxes on the saved list: select several, then Delete selected.
  const sel = useSelection(saved.map((d) => d.id))

  useEffect(() => {
    setSaved(loadLocalDesigns())
    // Somebody signed in or out: the list is theirs now.
    return onDeviceOwner(() => setSaved(loadLocalDesigns()))
  }, [])

  async function onSave() {
    if (!hasData || busy) return
    setBusy(true)
    setJustSaved(false)
    setError(null)
    try {
      const thumbnail = await renderThumbnailDataUrl(config)
      await deviceOwnerKnown()
      const { contentKind, contentFields } = useQrStore.getState()
      const { ok, designs } = saveLocalDesign({ name: qrDisplayName(config), config, thumbnail, contentKind, contentFields })
      setSaved(designs)
      if (!ok) {
        setError(designs.length > 0 ? `${t('studio.save_full')} ${t('studio.save_full_remove')}` : t('studio.save_full'))
        return
      }
      setJustSaved(true)
      window.setTimeout(() => setJustSaved(false), 1800)
    } catch (err) {
      console.error(err)
      setError(t('studio.save_failed', { message: (err as Error).message }))
    } finally {
      setBusy(false)
    }
  }

  // Restore the whole design. The stored config carries every field (including
  // any uploaded logo), so a full patch replaces the current one; jump to
  // Advanced so the restored styling is visible and editable.
  // The "What's it for?" card follows too: left on whatever was there before,
  // the next keystroke in it would overwrite the code just reopened.
  function onOpen(design: LocalDesign) {
    setCodeType('qr')
    setContent(design.contentKind ?? 'text', design.contentFields ?? {})
    applyPatch(design.config)
    setMode('advanced')
  }

  function onBackUp() {
    const day = new Date().toISOString().slice(0, 10)
    saveBlob(
      new Blob([backupText(loadLocalDesigns())], { type: 'application/json' }),
      `universal-qr-designs-${day}.json`,
    )
  }

  async function onRestore(file: File | undefined) {
    if (!file) return
    setError(null)
    setRestored(null)
    try {
      const backup = readBackup(await file.text())
      if (!backup) {
        setError(t('studio.restore_bad'))
        return
      }
      await deviceOwnerKnown()
      const { ok, designs, added, skipped } = restoreLocalDesigns(backup.designs)
      setSaved(designs)
      if (!ok) {
        setError(t('studio.restore_full'))
        return
      }
      const said = [added > 0 ? t.plural('studio.restored', added) : t('studio.restore_none')]
      if (added > 0 && skipped > 0) said.push(t.plural('studio.restore_skipped', skipped))
      if (backup.unreadable > 0) said.push(t.plural('studio.restore_unreadable', backup.unreadable))
      setRestored(said.join(' '))
    } catch (err) {
      console.error(err)
      setError(t('studio.restore_bad'))
    }
  }

  // One Remove and Delete selected share the same removal. The single Remove
  // has never asked first; Delete selected asks (the SelectionBar's confirm).
  function onRemove(ids: string[]) {
    try {
      setSaved(removeLocalDesigns(ids))
      setError(null)
    } catch (err) {
      // Storage refused the write: the design is still stored, so its row stays.
      console.error(err)
      setError(t('studio.save_failed', { message: (err as Error).message }))
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3 dark:bg-slate-900 dark:border-slate-800">
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('studio.save_title')}</span>
        <Chip size="sm">{t('studio.no_account')}</Chip>
      </div>
      <p className="text-xs text-slate-500 -mt-1.5 dark:text-slate-400">
        {t('studio.save_body')}
      </p>

      <button
        type="button"
        onClick={onSave}
        disabled={!hasData || busy}
        className={`${buttonClass()} w-full justify-start`}
      >
        <span className="u-btn__key" aria-hidden="true"><svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 3h8l2 2v12H5V3z M8 3v4h4 M7 12h6 M7 15h6" />
        </svg></span>
        {justSaved
          ? t('studio.saved')
          : busy
            ? t('studio.saving')
            : !hasData
              ? t('studio.enter_url_to_save')
              : t('studio.save_to_device')}
      </button>

      <div className="flex flex-wrap gap-2">
        {saved.length > 0 && (
          <button type="button" onClick={onBackUp} className={buttonClass('quiet', 'sm')}>
            {t('studio.backup_file')}
          </button>
        )}
        <button type="button" onClick={() => fileRef.current?.click()} className={buttonClass('quiet', 'sm')}>
          {t('studio.restore_file')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            void onRestore(e.target.files?.[0])
            // So the same file can be chosen again.
            e.target.value = ''
          }}
        />
      </div>

      {restored && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{restored}</p>}
      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      {saved.length > 0 && (
        <SelectionBar
          sel={sel}
          noun={{ one: t('studio.design_noun_one'), other: t('studio.design_noun_other') }}
          onDelete={onRemove}
        />
      )}

      {saved.length > 0 && (
        <ul className="space-y-2">
          {saved.map((design) => (
            // A saved design is a row you open: the suite's Orbit corner
            // (BRANDING.md → Boxes, A). The row stays a plain list item rather
            // than one big button, because its tick box, Open and Remove are
            // controls of their own.
            <li
              key={design.id}
              className="u-box u-box--orbit u-box--row flex flex-wrap items-center justify-end gap-2 bg-slate-50 p-2 sm:gap-3 dark:bg-slate-800"
            >
              <SelectCheckbox
                checked={sel.has(design.id)}
                onChange={() => sel.toggle(design.id)}
                label={t('studio.select_aria', { name: design.name || t('studio.untitled_design') })}
              />
              {/* ml-1: 12px after the tick box on a phone too (the row's 8px and this). */}
              <span className="ml-1 flex h-10 w-10 shrink-0 sm:ml-0 sm:h-12 sm:w-12 items-center justify-center overflow-hidden rounded bg-white ring-1 ring-slate-200 dark:ring-slate-600">
                {design.thumbnail && <img src={design.thumbnail} alt="" className="h-full w-full object-contain" />}
              </span>
              <span className="min-w-[7rem] flex-1">
                <span className="block truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                  {design.name || t('studio.untitled_design')}
                </span>
                <span className="block truncate text-[10px] text-slate-500 dark:text-slate-400" title={design.config.data}>
                  {design.config.data}
                </span>
              </span>
              <button
                type="button"
                onClick={() => onOpen(design)}
                className={`${buttonClass(undefined, 'sm')} shrink-0`}
              >
                {t('studio.open')}
              </button>
              <button
                type="button"
                onClick={() => onRemove([design.id])}
                aria-label={design.name ? t('studio.remove_design_aria', { name: design.name }) : t('studio.remove_saved_design_aria')}
                className={`${buttonClass('quiet', 'sm')} shrink-0`}
              >
                {t('studio.remove')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
