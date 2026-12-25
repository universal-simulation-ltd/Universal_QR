import { useEffect, useRef, useState } from 'react'
import QRCodeStyling from 'qr-code-styling'
import { useQrStore } from '../../stores/qrStore'
import { buildQrOptions, cornerStampGeometry, qrDisplayName, showsCornerMark } from '@unisim/qr'
import { composeShapedCanvas, fillsWholeImage } from '@unisim/qr'
import { forRender } from '../../lib/qrPayload'
import { UNISIM_MARK } from '@unisim/qr'
import EnlargeModal, { placeholderFromPreview, prewarmEnlarged } from './EnlargeModal'
import { contentSummary } from './Controls'
import RegenerateButton from './RegenerateButton'
import { useT } from '../../i18n'

/** `compact` lays the same preview out as a short row instead of a column — the
 *  code small on the left, its name and address beside it. Nothing about how the
 *  code is RENDERED changes: it is the same instance, the same config and the
 *  same two render paths, only smaller on screen. That matters, because the
 *  compact form is what a phone user judges the code by (see PinnedPreview), and
 *  a preview that came from a different code path is a preview that can lie. */
export default function QrPreview({ compact = false }: { compact?: boolean } = {}) {
  const t = useT()
  const config = useQrStore((s) => s.config)
  const contentKind = useQrStore((s) => s.contentKind)
  const contentFields = useQrStore((s) => s.contentFields)
  const summary = contentSummary(contentKind, contentFields, config.data)
  const title = config.name.trim() || summary.title || qrDisplayName(config)
  const holderRef = useRef<HTMLDivElement>(null)
  const qrRef = useRef<QRCodeStyling | null>(null)
  const [enlarged, setEnlarged] = useState(false)
  const [placeholder, setPlaceholder] = useState<string | null>(null)

  const hasData = config.data.trim().length > 0

  // The enlarged render is the slow part, and it used to start only once the
  // click had flipped state and React had committed the portal. Pointerdown is
  // typically 100-300ms ahead of that on a phone (the whole tap-and-release),
  // and the result is memoised, so by the time the modal asks for it the render
  // is often already done. Costs nothing when the press turns out to be a drag:
  // the same code would have been rendered on the next real tap anyway.
  function handlePointerDown() {
    if (!hasData) return
    prewarmEnlarged(config)
  }

  function handlePreviewClick() {
    if (!hasData) return
    // Snapshot the canvas that is ALREADY on screen so the modal opens showing
    // the code, soft, instead of an empty square. Read before the state flip,
    // while the preview is still mounted and painted.
    setPlaceholder(placeholderFromPreview(holderRef.current))
    setEnlarged(true)
  }

  const shaped = config.frameShape !== 'square'
  // A shaped design normally leaves the corners of the image transparent, so the
  // card behind it shows the checker. A star BEHIND the code is the exception —
  // it paints the whole square — and checkering the card would then draw a
  // checked border around an image that has no transparency in it.
  const checker = config.bgTransparent || (shaped && !fillsWholeImage(config))

  // Create the instance once. It is deliberately NOT appended here — the render
  // effect below owns the holder's contents.
  //
  // ⚠️ Appending on mount painted the plain SQUARE code, unstyled, at its full
  // `config.size` (512 px) inside a card that is at most 360 px wide, and left
  // it there until the async composite resolved. On a shaped preset — and every
  // load deals a random one, so Star or Circle most visits — that read as the
  // QR flashing up oversized and then snapping into the plate, made worse by
  // `qr-pop` fading the wrong frame in over 320 ms.
  useEffect(() => {
    qrRef.current = new QRCodeStyling(buildQrOptions(forRender(config)))
    return () => {
      qrRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Re-render on any config change and keep the canvas responsive.
  //
  // Two paths on purpose. A square code stays on the library's own live canvas,
  // updated in place — synchronous, no flicker while typing a URL, and exactly
  // what shipped. A shaped code has to be composited (plate + inset code), which
  // is async, so it swaps the holder's contents for a canvas we drew ourselves.
  // The `cancelled` latch matters: keystrokes queue several composites and the
  // last one to *finish* is not necessarily the last one *asked for*.
  useEffect(() => {
    function style(canvas: HTMLCanvasElement) {
      canvas.style.width = '100%'
      canvas.style.height = 'auto'
      canvas.style.maxWidth = `${config.size}px`
      canvas.style.display = 'block'
    }

    if (!shaped) {
      // The holder is showing the library's own canvas only if it has been
      // appended and not since replaced. On first paint it is empty; coming back
      // from a shaped design it holds OUR canvas with the library's detached, and
      // updating that would repaint something nobody can see. Either way,
      // (re-)append before updating.
      const live = holderRef.current?.querySelector('canvas:not([data-composed])')
      if (!live && holderRef.current && qrRef.current) {
        holderRef.current.innerHTML = ''
        qrRef.current.append(holderRef.current)
      }
      qrRef.current?.update(buildQrOptions(forRender(config)))
      const canvas = holderRef.current?.querySelector('canvas')
      if (canvas) style(canvas)
      return
    }

    let cancelled = false
    composeShapedCanvas(forRender(config), config.size)
      .then((canvas) => {
        if (cancelled || !holderRef.current) return
        canvas.dataset.composed = 'true'
        style(canvas)
        holderRef.current.innerHTML = ''
        holderRef.current.appendChild(canvas)
      })
      .catch(() => { /* a transient bad config (e.g. empty data) — keep the last frame */ })
    return () => { cancelled = true }
  }, [config, shaped])

  // For a shaped code the stamp is already painted into the composed canvas
  // (it has to be — it sits inside the plate, not the image corner), so the DOM
  // overlay below would double it up.
  const stamp = showsCornerMark(config) && !shaped
  const { badge, inset } = cornerStampGeometry(config.size, config.margin)
  const badgePct = (badge / config.size) * 100
  const insetPct = (inset / config.size) * 100

  return (
    <div className={compact ? 'flex items-center gap-3' : 'flex flex-col items-center gap-4'}>
      {/* Where the code is framed: the suite's Viewfinder box (BRANDING.md →
          Boxes, D). Four corner brackets round the plate, all muted while
          there is nothing to show yet, the leading one lit once a code is in
          frame. The brackets sit on the page's own ground, a step out from the
          plate, because the plate is content (any colour the code is given)
          and a bracket drawn on it could vanish into it. */}
      <div
        className={`u-box u-box--frame ${hasData ? '' : 'u-box--empty'} rounded-lg bg-transparent ${
          compact ? 'u-box--row shrink-0 p-1.5' : 'w-full max-w-[360px] p-2'
        }`}
      >
      <div
        // A shaped code needs the checker behind it too, even with an opaque
        // plate colour: painting that same colour on the square card behind the
        // circle would fill the corners back in and hide the silhouette. See
        // `checker` above for the one shape that opts back out.
        //
        // ⚠️ The checker is the code's preview GROUND, i.e. content, so dark
        // mode must not recolour it. Its squares are drawn over whatever is
        // behind the card — the page (slate-100) in the studio column, the
        // pinned card (white) on a phone — so in dark mode that same colour is
        // pinned onto the card itself, and a see-through code is judged against
        // exactly what it always was. The plate colour and the "nothing to show
        // yet" veil sit on content too, so they carry no dark: variants at all.
        className={`relative shadow-sm border border-slate-200 dark:border-slate-700 group ${
          compact
            ? 'w-[7.5rem] shrink-0 rounded-xl p-2'
            : 'w-full rounded-2xl p-3 sm:p-4'
        } ${checker ? `checker-bg ${compact ? 'dark:bg-white' : 'dark:bg-slate-100'}` : ''} ${hasData ? 'cursor-pointer' : ''}`}
        style={checker ? undefined : { background: config.bgColor }}
        onClick={handlePreviewClick}
        onPointerDown={handlePointerDown}
        role={hasData ? 'button' : undefined}
        tabIndex={hasData ? 0 : undefined}
        aria-label={hasData ? t('studio.enlarge_aria') : undefined}
        onKeyDown={(e) => {
          if (hasData && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            handlePreviewClick()
          }
        }}
      >
        {/* Tight wrapper so the corner-stamp % coordinates line up with the canvas */}
        <div className="relative leading-[0] qr-pop">
          {/* Square by CSS, not by its contents: a shaped design composites
              asynchronously, so the holder is briefly empty on first paint and
              an auto-height box would collapse and then pop the card open. */}
          <div
            ref={holderRef}
            className="w-full aspect-square"
            aria-label={t('studio.qr_code_for', { name: qrDisplayName(config) })}
            role="img"
          />

          {stamp && (
            <div
              aria-hidden="true"
              className="absolute aspect-square rounded-lg shadow-md ring-1 ring-black/5 bg-white p-[8%]"
              style={{
                width: `${badgePct}%`,
                right: `${insetPct}%`,
                bottom: `${insetPct}%`
              }}
            >
              <img src={UNISIM_MARK} alt="" className="w-full h-full object-contain" />
            </div>
          )}

          {!hasData && (
            <div
              className={`absolute inset-0 flex items-center justify-center rounded-xl bg-white/85 backdrop-blur-sm text-center ${
                compact ? 'px-2' : 'px-6'
              }`}
            >
              <p className={compact ? 'text-[11px] leading-tight text-slate-500' : 'text-sm text-slate-500'}>
                {compact ? t('studio.nothing_yet') : t('studio.enter_to_generate')}
              </p>
            </div>
          )}

          {/* Hover-to-enlarge is a mouse affordance, and the pill does not fit a
              120px code anyway — the compact form says "Tap to enlarge" in its
              caption instead. */}
          {hasData && !compact && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-slate-900/70 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"
            >
              <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-md">
                <svg viewBox="0 0 16 16" className="w-4 h-4" aria-hidden="true">
                  <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M10.5 10.5 L14 14 M7 5 V9 M5 7 H9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                {t('studio.tap_to_enlarge')}
              </span>
            </div>
          )}
        </div>
      </div>
      </div>

      <div className={compact ? 'min-w-0 flex-1 text-left' : 'text-center min-w-0 max-w-[360px]'}>
        <div className={`font-semibold text-slate-900 dark:text-slate-100 truncate ${compact ? 'text-sm' : ''}`}>
          {title}
        </div>
        {hasData && summary.detail && (
          <div className="text-xs text-slate-500 truncate dark:text-slate-400" title={summary.detail}>
            {summary.detail}
          </div>
        )}
        {compact && hasData && (
          <div className="mt-1 text-[11px] font-medium text-orange-700 dark:text-orange-400">{t('studio.tap_code_to_enlarge')}</div>
        )}
        {/* The compact (phone) layout has no room beside the code, so the
            pinned card puts it on its own full-width row instead. */}
        {!compact && (
          <div className="mt-3">
            <RegenerateButton />
          </div>
        )}
      </div>

      {enlarged && (
        <EnlargeModal config={config} placeholder={placeholder} onClose={() => setEnlarged(false)} />
      )}
    </div>
  )
}
