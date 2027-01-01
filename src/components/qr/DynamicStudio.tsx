import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { Chip, SignInDialog, SelectionBar, phoneConfirm, usePhoneLayer, useSelection, useUniversal, useUser, useCredits, useAppFreeToken, useOrgBranding, withReturnUrl, buttonClass, useTwoStepVerifiedTick } from '@unisim/sdk'
import { CONTAINER } from '../../lib/layout'
import { DEFAULT_CONFIG, type QrDesign } from '@unisim/qr'
import { useQrStore } from '../../stores/qrStore'
import { downscaleDataUrl } from '../../lib/imageScale'
import {
  createDynamicCode,
  deleteDynamicCode,
  listDynamicCodes,
  type DynamicCode,
} from '../../lib/dynamicCodes'
import { useFreeAllowance, isNearLimit } from '../../lib/useFreeAllowance'
import BrandingControls, { type LogoMode } from './BrandingControls'
import DynamicCodeCard from './DynamicCodeCard'
import { getT, useT } from '../../i18n'

// Only its origin is used, by the in-app sign-in's "manage your account" link.
// Sign-in itself happens in <SignInDialog /> right here: linking to the hub's
// /login navigated away from the code being worked on, and the hub then sent a
// newcomer on to the Assess portal, not back here.
const SIGNIN_URL = 'https://app.unisim.co.uk/login'
// The hub's create-a-company form (app.unisim.co.uk no longer makes every new
// Universal ID create one at sign-in, 2026-10-02).
const SET_UP_COMPANY_URL = 'https://app.unisim.co.uk/branding'
// Nothing is for sale for the everyday apps (2026-10-03): at the free limit the
// note says how to make room, and one quiet link asks people who need more to
// tell us — that is the signal for when a paid tier is worth building. It is a
// support link, not a purchase link, so the phone apps show it too.
const NEED_MORE_URL = 'https://www.unisim.co.uk/support'

// Limits are only mentioned once someone comes close to one — never before
// sign-up, never below 80% used (see near_limit, whose numbers come from the
// free_allowance_status RPC because the allowances change; never type one in).
// Kept jargon-light: "free dynamic codes", not tokens.
// Read at call time, not at module load, so they follow the active language.
const atLimit = () => getT()('dynamic.at_limit')
const atLimitMakeRoom = () =>
  getT()('dynamic.at_limit_make_room')

class IconMissing extends Error {}

// The "Dynamic" tab — a hosted feature that needs a Universal ID. A dynamic code encodes a short
// redirect the owner can re-point later, and every scan is counted. Each live
// code holds one token (the org's free "Everyday" token first, then a purchased
// credit), returned when the code is deleted — but the UI only talks about that
// allowance once it has run out (see atLimit). The free static designer is a
// sibling tab and is never touched by any of this.
export default function DynamicStudio() {
  const t = useT()
  const brandingPanelId = useId()
  const { supabase, session, activeOrgId } = useUniversal()
  const { user } = useUser()
  const { credits, refresh: refreshCredits } = useCredits()
  const { status: freeToken, refresh: refreshFreeToken } = useAppFreeToken('qr')
  const { status: allowance, refresh: refreshAllowance } = useFreeAllowance('qr')
  const { icon_url: orgIconUrl, brand_color: orgColor } = useOrgBranding()
  const setView = useQrStore((s) => s.setView)
  const [signInOpen, setSignInOpen] = useState(false)
  const dynamicBrand = useQrStore((s) => s.dynamicBrand)
  const setDynamicBrand = useQrStore((s) => s.setDynamicBrand)
  const patchDynamicDesign = useQrStore((s) => s.patchDynamicDesign)
  const resetDynamicBrand = useQrStore((s) => s.resetDynamicBrand)
  // Branding is a lot of controls — keep it collapsed by default so the create
  // form and code list are front and centre.
  const [brandingOpen, setBrandingOpen] = useState(false)

  // The org's 1:1 icon is a remote URL; fetch it to a data URL so it can go in
  // the QR centre and survive a canvas download without tainting.
  const [orgIcon, setOrgIcon] = useState<string | null>(null)
  useEffect(() => {
    if (!orgIconUrl) { setOrgIcon(null); return }
    let alive = true
    fetch(orgIconUrl)
      .then((r) => {
        // A company logo that has since been removed answers 404 with a short
        // error page. That is no icon: read as one, it went into the middle of
        // the code (and into its saved design) as a broken picture.
        if (!r.ok) throw new IconMissing()
        return r.blob()
      })
      .then((blob) => new Promise<string>((res, rej) => {
        const fr = new FileReader()
        fr.onload = () => res(String(fr.result))
        fr.onerror = rej
        fr.readAsDataURL(blob)
      }))
      // Downscaled on the way in: this data URI is copied into every code's
      // saved design now (migration 0129), so a 4 MP org icon would be carried
      // in full on every row and every list query rather than just on screen.
      .then((d) => downscaleDataUrl(d))
      .then((d) => { if (alive) setOrgIcon(d) })
      // CORS-blocked: fall back to the URL. A missing file: the UNI·SIM mark.
      .catch((err) => { if (alive) setOrgIcon(err instanceof IconMissing ? null : orgIconUrl) })
    return () => { alive = false }
  }, [orgIconUrl])

  // The branding a NEW code is born wearing: org colour + org icon by default,
  // with per-field overrides. Falls back to the standard UNI·SIM look when there's
  // no org branding (e.g. a personal account).
  //
  // ⚠️ It is no longer what existing codes are drawn in. Since migration 0129 a
  // code keeps the design it was created with, so this panel sets a default and
  // is a starting point for the per-code editor — it cannot reach back and
  // re-skin a code that is already on a flyer. Codes made before that have no
  // saved design and DO still follow it (see `dynamicQrConfig`), which is what
  // keeps them looking exactly as they did.
  const brandColor = dynamicBrand.color ?? orgColor ?? DEFAULT_CONFIG.fgColor
  const brandLogo =
    dynamicBrand.logoMode === 'custom' ? dynamicBrand.logo
      : dynamicBrand.logoMode === 'none' ? null
        : orgIcon
  // Memoised so its object identity is stable while nothing changes — otherwise
  // the example preview + every code's QR would re-mount on each render.
  //
  // The design bag goes on FIRST and the org-aware fields over the top: a
  // module colour the user picked lives in `dynamicBrand.color`, and pressing
  // "use org" clears it, which has to beat whatever `design.fgColor` a preset
  // left behind. `cornerColor` needs no such treatment — the renderer resolves
  // `matchCornerColor ? fgColor : cornerColor`, so a matched corner already
  // follows the module colour wherever it came from.
  const brandConfig = useMemo<QrDesign>(() => ({
    ...DEFAULT_CONFIG,
    ...dynamicBrand.design,
    fgColor: brandColor,
    logoDataUrl: brandLogo,
    unisimMark: dynamicBrand.logoMode === 'org' && !orgIcon, // UNI·SIM mark only when nothing else fills the centre
  }), [brandColor, brandLogo, orgIcon, dynamicBrand.design, dynamicBrand.logoMode])
  const hasOrgBranding = !!(orgColor || orgIcon)

  // Fold a QrDesign patch from the shared controls into the DynamicBrand store.
  //
  // The patch is kept WHOLE (see the store's `design` bag): translating it
  // field by field is what silently swallowed the Star preset's `frameShape`.
  // The one thing still read out of it is the module colour — setting that
  // explicitly is what stops the code following the organisation's.
  function applyConfigPatch(patch: Partial<QrDesign>) {
    patchDynamicDesign(patch)
    if (patch.fgColor !== undefined) setDynamicBrand({ color: patch.fgColor })
  }

  function onLogoMode(mode: LogoMode) {
    setDynamicBrand({ logoMode: mode })
  }

  const [codes, setCodes] = useState<DynamicCode[] | null>(null)
  const [target, setTarget] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Tick boxes on "Your dynamic codes": select several, then Delete selected.
  const sel = useSelection(codes?.map((c) => c.id) ?? [])

  const signedIn = !!session?.user && session.user.is_anonymous !== true
  // Back closes the sign-in box first. It is the SDK's and keeps no history
  // entry of its own, so its layer is here (one entry while it is open).
  usePhoneLayer('sheet', () => setSignInOpen(false), { open: signInOpen && !signedIn })
  const tokens = credits ?? 0
  const canCreate = freeToken === 'available' || tokens > 0

  const refreshList = useCallback(() => {
    if (!signedIn) { setCodes([]); return }
    listDynamicCodes(supabase)
      .then(setCodes)
      .catch(() => setCodes([]))
  }, [supabase, signedIn])

  // Re-read once a two-step code is accepted: platform 0347 hides a company's
  // rows from a session that owes one, and a refused read is just empty.
  const twoStepTick = useTwoStepVerifiedTick()
  useEffect(() => { refreshList() }, [refreshList, activeOrgId, twoStepTick])

  // Pick up a sign-in that completed on the hub (another tab / full-page login)
  // without needing a manual refresh. When signed out, watch for the tab regaining
  // focus or an auth event; if a real (non-anonymous) session now exists but the
  // app still initialised signed-out, reload once so the SDK — and its token /
  // credit hooks — re-read it. Runs only while signed out, so it can't loop.
  useEffect(() => {
    if (signedIn) return
    let cancelled = false
    const catchUp = async () => {
      try {
        const { data } = await supabase.auth.getSession()
        const s = data.session
        if (!cancelled && s?.user && s.user.is_anonymous !== true) window.location.reload()
      } catch { /* offline / not signed in — nothing to catch up */ }
    }
    const onAuth = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') catchUp()
    })
    const onVisible = () => { if (document.visibilityState === 'visible') catchUp() }
    window.addEventListener('focus', catchUp)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      onAuth.data.subscription.unsubscribe()
      window.removeEventListener('focus', catchUp)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [signedIn, supabase])

  async function onCreate() {
    if (!target.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      // The branding goes in WITH the code. From here it belongs to that code
      // and this panel cannot change it again — only the ✏️ on its own card can.
      const res = await createDynamicCode(supabase, target, name, brandConfig)
      if (!res.ok) {
        setError(
          res.error === 'design_too_large'
            ? t('dynamic.error_branding_too_large')
            : res.error === 'no_credits' || res.error === 'token_in_use'
              ? atLimitMakeRoom()
              : res.error === 'no_org'
                ? t('dynamic.error_no_org')
                : res.error ?? t('dynamic.error_could_not_create'),
        )
      } else {
        setTarget('')
        setName('')
        refreshCredits()
        refreshFreeToken()
        refreshAllowance()
        refreshList()
      }
    } finally {
      setBusy(false)
    }
  }

  // One Delete and Delete selected share this, after their own confirm. Each
  // code is deleted in turn (which returns its token); the first one that
  // fails stops the run and says so, and the list is re-read so it shows what
  // is really left.
  async function deleteCodes(ids: string[]) {
    if (busy || ids.length === 0) return
    setBusy(true)
    setError(null)
    let removed = 0
    try {
      for (const id of ids) {
        const res = await deleteDynamicCode(supabase, id)
        if (!res.ok) {
          setError(res.error ?? t('dynamic.error_could_not_delete'))
          break
        }
        removed++
      }
      if (removed > 0) {
        refreshCredits()
        refreshFreeToken()
        refreshAllowance()
        refreshList()
      }
    } finally {
      setBusy(false)
    }
  }

  async function onDelete(code: DynamicCode) {
    if (busy) return
    if (!window.confirm(t('dynamic.confirm_delete', { name: code.name?.trim() || code.code }))) return
    await deleteCodes([code.id])
  }

  // Delete selected's confirm: the SDK's "Delete 3 dynamic codes? This cannot
  // be undone." plus the same warning the single Delete gives about scans.
  function confirmDeleteSelected(message: string) {
    return phoneConfirm({
      message: `${message} ${t('dynamic.confirm_delete_many_note')}`,
      confirmLabel: t('dynamic.delete'),
      danger: true,
    })
  }

  return (
    <div className={`${CONTAINER} py-6 lg:py-10`}>
      <header className="max-w-2xl">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
            {t('dynamic.title')}
          </h1>
          <Chip size="sm">{t('dynamic.requires_universal_id')}</Chip>
        </div>
        {/* `break-words` on the example link: it is one unbreakable token, so at
            ~320px it is wider than its column and used to poke a couple of
            pixels past the viewport on its own — separately from, and as well
            as, the grid track fixed below. */}
        <p className="mt-2 text-slate-600 dark:text-slate-300">
          {t.rich('dynamic.intro', {
            link: <code className="break-words text-slate-600 dark:text-slate-400">opensource.unisim.co.uk/qr/r/…</code>,
          })}
        </p>
      </header>

      {!signedIn ? (
        <div className="mt-6 max-w-2xl rounded-2xl border border-orange-200 bg-white p-6 shadow-sm dark:border-orange-500/30 dark:bg-slate-900">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t('dynamic.signin_title')}</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {t.rich('dynamic.signin_body', {
              id: <strong>Universal ID</strong>,
              qr: <button type="button" className="font-semibold text-orange-700 hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300" onClick={() => setView('static')}>{t('dynamic.signin_body_qr_tab')}</button>,
            })}
          </p>
          <button type="button" onClick={() => setSignInOpen(true)} className={`${buttonClass('primary')} mt-4`}>
            {t('dynamic.signin_button')}
          </button>
          <SignInDialog open={signInOpen} onClose={() => setSignInOpen(false)} hubLoginHref={SIGNIN_URL} initialMode="signup" />
        </div>
      ) : (
        <>
        {/* Branding — a live example + controls; defaults to the org's, and is
            what a NEW code is created wearing. Existing codes keep their own. */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:bg-slate-900 dark:border-slate-800">
          <div className="flex items-start justify-between gap-3">
            <button
              type="button"
              onClick={() => setBrandingOpen((v) => !v)}
              aria-expanded={brandingOpen}
              aria-controls={brandingPanelId}
              className="group flex min-w-0 flex-1 items-start gap-2 text-left"
            >
              <svg viewBox="0 0 12 12" className={`mt-1 h-3 w-3 shrink-0 text-slate-400 transition-transform ${brandingOpen ? 'rotate-90' : ''}`} aria-hidden="true">
                <path d="M4 2 L8 6 L4 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div className="min-w-0">
                <h2 className="font-semibold text-slate-900 group-hover:text-orange-700 dark:text-slate-100 dark:group-hover:text-orange-400">{t('dynamic.branding_title')}</h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {hasOrgBranding
                    ? t('dynamic.branding_hint_org')
                    : t('dynamic.branding_hint_no_org')}
                </p>
              </div>
            </button>
            {brandingOpen && (
              <button type="button" onClick={resetDynamicBrand} className="shrink-0 text-xs font-semibold text-slate-500 hover:text-orange-700 dark:text-slate-400 dark:hover:text-orange-400">{t('dynamic.branding_reset')}</button>
            )}
          </div>

          {brandingOpen && (
            <div id={brandingPanelId}>
            <BrandingControls
              config={brandConfig}
              onPatch={applyConfigPatch}
              previewData="https://www.unisim.co.uk"
              previewCaption={t('dynamic.branding_preview_caption')}
              previewLabel={t('dynamic.branding_preview_label')}
              logo={{
                mode: dynamicBrand.logoMode,
                orgIconAvailable: !!orgIcon,
                onMode: onLogoMode,
                onUpload: (logo) => setDynamicBrand({ logoMode: 'custom', logo }),
              }}
              colorFollowsOrg={{
                canFollow: dynamicBrand.color != null && !!orgColor,
                onFollow: () => setDynamicBrand({ color: null }),
              }}
            />
            </div>
          )}
        </section>

        {/* ⚠️ `grid-cols-1` is load-bearing below `lg`, not decoration. Without an
            explicit track the single mobile column is `auto`, and an `auto`
            track is floored at its items' MIN-CONTENT width — which no amount
            of `truncate` or `min-w-0` inside the card can lower, because
            `truncate` sets `white-space: nowrap` and so makes an element's
            min-content equal its max-content. One dynamic code with a long
            redirect line was enough to push that floor past the viewport, and
            because a grid stretches every item to the track, the create panel
            and the whole page went with it: the document scrolled sideways and
            the header, labels and card text were all clipped off the left edge.
            Tailwind's `grid-cols-1` is `repeat(1, minmax(0, 1fr))` — the `0`
            minimum is the fix, and it is the same guard the `lg:` tracks below
            already spell out by hand. */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start">
          {/* Create panel */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-6 dark:bg-slate-900 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900 dark:text-slate-100">{t('dynamic.new_code_title')}</h2>
              {/* No allowance chip while there is room — only a neutral count
                  of tokens someone has actually bought. */}
              {tokens > 0 && (
              <span className="rounded-lg bg-orange-50/70 px-2.5 py-1 text-xs font-semibold text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
                {t.plural('dynamic.purchased_tokens', tokens)}
              </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('dynamic.signed_in_as', { email: user?.email ?? '' })}</p>

            <label htmlFor="dyn-target" className="mt-4 block text-sm font-medium text-slate-700 dark:text-slate-300">{t('dynamic.destination_label')}</label>
            <input
              id="dyn-target"
              type="url"
              inputMode="url"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="https://example.com/landing"
              className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3 text-base text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/40 dark:bg-slate-950 dark:border-slate-700 dark:text-slate-100"
            />

            <label htmlFor="dyn-name" className="mt-3 block text-sm font-medium text-slate-700 dark:text-slate-300">{t.rich('dynamic.name_label', { optional: <span className="font-normal text-slate-400">{t('dynamic.optional')}</span> })}</label>
            <input
              id="dyn-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('dynamic.name_placeholder')}
              className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/40 dark:bg-slate-950 dark:border-slate-700 dark:text-slate-100"
            />

            {canCreate ? (
              <button
                type="button"
                onClick={onCreate}
                disabled={busy || !target.trim()}
                className={`${buttonClass('primary')} mt-4 w-full`}
              >
                {busy ? t('dynamic.creating') : t('dynamic.create')}
              </button>
            ) : freeToken === null ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">{t('dynamic.checking_account')}</p>
            ) : (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/60 dark:bg-amber-950/40">
                <p className="text-sm text-amber-800 dark:text-amber-200">
                  {freeToken === 'held'
                    ? atLimitMakeRoom()
                    : atLimit()}
                </p>
                <a href={NEED_MORE_URL} target="_blank" rel="noreferrer" className="mt-1.5 inline-block text-xs text-amber-800 underline underline-offset-2 hover:text-amber-950 dark:text-amber-200 dark:hover:text-amber-50">
                  {t('dynamic.need_more')}
                </a>
              </div>
            )}
            {/* The one exception to "no limit talk while there is room": once
                80% of the free dynamic codes are live, a quiet heads-up. The
                numbers come from the backend (they are tunable) — never typed in. */}
            {canCreate && isNearLimit(allowance) && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {t('dynamic.near_limit', { used: allowance.used, limit: allowance.limit })}
              </p>
            )}
            {error && <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
            {error && error === t('dynamic.error_no_org') && (
              <a href={withReturnUrl(SET_UP_COMPANY_URL)} className={`${buttonClass('primary')} mt-2`}>
                {t('dynamic.setup_company_button')}
              </a>
            )}
          </section>

          {/* Codes list */}
          <section>
            <h2 className="mb-3 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('dynamic.your_codes')}</h2>
            {codes === null ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">{t('dynamic.loading')}</p>
            ) : codes.length === 0 ? (
              // No codes yet: an empty state, so the suite's Viewfinder box with
              // nothing in frame (BRANDING.md → Boxes, D), all four corners
              // muted and no dashed outline.
              <div className="u-box u-box--frame u-box--empty p-8">
                <p className="text-sm text-slate-500 dark:text-slate-400">{t('dynamic.empty')}</p>
              </div>
            ) : (
              <>
              <SelectionBar
                sel={sel}
                noun={{ one: t('dynamic.code_noun_one'), other: t('dynamic.code_noun_other') }}
                onDelete={deleteCodes}
                confirm={confirmDeleteSelected}
                className="mb-3"
              />
              {/* space-y-5: room above each card for its key tab. */}
              <ul className="space-y-5">
                {codes.map((c) => (
                  <DynamicCodeCard
                    key={c.id}
                    code={c}
                    studioBrand={brandConfig}
                    orgIcon={orgIcon}
                    busy={busy}
                    onChanged={refreshList}
                    onDelete={onDelete}
                    selected={sel.has(c.id)}
                    onToggleSelect={() => sel.toggle(c.id)}
                  />
                ))}
              </ul>
              </>
            )}
          </section>
        </div>
        </>
      )}
    </div>
  )
}
