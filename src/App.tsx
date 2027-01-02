import { Capacitor } from '@capacitor/core'
import { DefaultViewSelect, UniversalAppsNavBar, UpdateNotice, type AboutAppConfig } from '@unisim/sdk'
// Generated — `npm run credits` after any dependency change. Never edit it by
// hand: it is read off the installed tree, so a hand-kept list drifts from the
// lockfile the first time anyone upgrades anything, and a credits list naming a
// package we removed is worse than no list at all.
import credits from './generated/credits.json'
import AppMenu from './components/Header/AppMenu'
import ProductLogo from './components/Header/ProductLogo'
import QrApp from './components/qr/QrApp'
import { CONTAINER } from './lib/layout'
import { useQrStore } from './stores/qrStore'
import { useThemeStore } from './stores/themeStore'
import { useSystemBarsStyle } from './lib/systemBars'
import { KNOWLEDGE_BASE } from './knowledge'
import { useT } from './i18n'

const REPO_URL = 'https://github.com/universal-simulation-ltd/Universal_QR'

// "About this app" — drawn by the SDK at the foot of "Tune this app" (SDK
// 0.161.0; it was the last row of Actions ▸ Advanced until 2026-09-27).
//
// ⚠️ subject / except / headline stay ENGLISH on purpose — they are not missed
// i18n keys. The SDK translates all three itself, from its privacy catalogue
// (`privacyCopy.ts`) keyed by their EXACT English, into every suite language.
// Passing our own translation in would miss that catalogue, and a miss makes
// the SDK render the whole privacy note in English. Rewording one means adding
// the new wording to the SDK catalogue (or passing an `{ en, fr, … }` map).
const ABOUT: AboutAppConfig = {
  repo:    REPO_URL,
  subject: 'What you type',
  except:  'a code you save to your account',
  headline: 'Other QR sites build your code on their servers, and a dynamic one can be changed or tracked later.',
  version: __APP_VERSION__,
  credits,
  noticesHref: 'https://github.com/universal-simulation-ltd/Universal_QR/blob/main/THIRD-PARTY-NOTICES.md',
}

export default function App() {
  const t = useT()
  // The RESOLVED theme ('light' | 'dark'), never the raw preference: the SDK's
  // bar and its dropdowns come in two colourways, and 'system' is not one.
  const theme = useThemeStore((s) => s.effective)
  // The native status bar (its strip on Android, and the glyphs) follows it.
  useSystemBarsStyle(theme)
  return (
    // ⚠️ pt-[env(safe-area-inset-top)] is for the native (Capacitor) build, not
    // the web one. Capacitor runs the app in a FULL-SCREEN WKWebView, and
    // index.html asks for `viewport-fit=cover`, so without this the navbar
    // renders UNDERNEATH the status bar and Dynamic Island — the product name
    // sitting on the clock and the menu button unreachable behind the notch.
    // In a browser the inset is 0, so it is a no-op on web and on desktop.
    //
    // It lives here rather than in @unisim/sdk's UniversalAppsNavBar because
    // that bar is shared by every Universal App and the padding belongs to
    // whichever of them is wrapped for a phone. Universal PDF carries the same
    // line for the same reason.
    //
    // pb-[var(--u-dock-space)]: on a phone the section tray docks at the foot
    // of the screen (SDK 0.222). The SDK pads <body> by the same amount, but
    // html/body are height:100% here, so the page overflows body and that
    // padding never reaches the end of the scroll. Padding this box does: the
    // footer scrolls clear of the dock. 0 from 768px up.
    <div className="flex flex-col min-h-screen pb-[var(--u-dock-space,0px)] bg-slate-100 dark:bg-slate-950 pt-[env(safe-area-inset-top)]">
      <UniversalAppsNavBar
        // Signed in, the bar says whose it is: "Bradley’s QR Codes" ("James’ QR Codes",
        // "My QR Codes" with no name), and Tune this app gets the account area (James, 2026-11-10 rollout).
        // The account box is Tune this app ▸ Your Universal ID (Call me, App name — "Your …" or the
        // product's own name — email, the hub, Sign out), as BlackBook and PDF; no greeting in the bar
        // (James, 2026-10-30: "make this style the global rule").
        accountInTune
        // In the app's language; only English says “’s”, and a name ending in s takes the apostrophe alone.
        personalTitle={(name) => {
          if (!name) return t('app.personal_title_mine')
          const title = t('app.personal_title', { name })
          return /s$/i.test(name.trim()) ? title.replace(`${name}’s`, `${name}’`) : title
        }}
        product="qr"
        productLogo={<ProductLogo />}
        actions={<AppMenu />}
        theme={theme}
        // Puts this app's colour scheme override (Follow global / Light / Dark /
        // System) in the SDK's App preferences dialog — the menu's own
        // Appearance rows moved there with SDK 0.143.
        themeStore={useThemeStore}
        suiteSwitcherIconSrc={`${import.meta.env.BASE_URL}unisim-icon.png`}
        contentClassName={CONTAINER}
        // Actions ▸ Advanced ▸ Knowledge base (SDK 0.163.0): this app's own
        // articles, bundled from ./knowledge so they read offline.
        knowledgeBase={KNOWLEDGE_BASE}
        about={ABOUT}
        // Where the app opens, and which editor mode — the twins of
        // double-tapping a tab or a mode, for anybody who cannot double-tap
        // (James, 2026-09-30).
        appPreferences={
          <>
            <DefaultViewSelect
              id="view"
              label={t('app.pref_opens_on')}
              fallback="static"
              views={[
                { value: 'static', label: t('app.tab_qr') },
                { value: 'scan', label: t('app.tab_scan') },
                { value: 'dynamic', label: t('app.tab_dynamic') },
              ]}
            />
            <DefaultViewSelect
              id="mode"
              label={t('app.pref_designer_opens_in')}
              fallback="simple"
              views={[
                { value: 'simple', label: t('studio.mode_simple') },
                { value: 'branding', label: t('studio.mode_branding') },
                { value: 'advanced', label: t('studio.mode_advanced') },
              ]}
            />
          </>
        }
        // "Reset to defaults" at the foot of Tune this app. The SDK asks in
        // place first, so no confirm() of our own any more. The SDK's half
        // forgets the two "opens on" choices above by itself.
        onResetDefaults={useQrStore.getState().reset}
      />

      {/* Renders nothing until this tab is genuinely running superseded code.
          See the SDK's useAppUpdate: an autoUpdate PWA hands the new worker
          control but leaves the running page on its old JavaScript. */}
      <div className={`${CONTAINER} pt-4 empty:hidden`}>
        <UpdateNotice />
      </div>

      <main className="flex-1">
        <QrApp />
      </main>

      {/* The website's footer, so not in the phone app: About and the source
          link are in Tune this app there. */}
      {!Capacitor.isNativePlatform() && (
      <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className={`${CONTAINER} py-4 flex flex-row items-center gap-3 sm:gap-4 text-xs text-slate-500 dark:text-slate-400`}>
          <span>
            {t.rich('app.footer_with_love', {
              heart: (
                <>
                  <span aria-hidden="true" className="text-orange-600">&hearts;</span>
                  <span className="sr-only">{t('app.footer_love_sr')}</span>
                </>
              ),
              link: (
                <a href="https://www.unisim.co.uk" target="_blank" rel="noreferrer" className="text-slate-700 hover:text-orange-700 underline-offset-2 hover:underline dark:text-slate-300 dark:hover:text-orange-400">
                  UNISIM.co.uk
                </a>
              ),
            })}
          </span>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            aria-label={t('app.github_aria')}
            title={t('app.github_title')}
            className="ml-auto shrink-0 inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5" aria-hidden="true">
              <path d="M12 .5C5.65.5.5 5.65.5 12.02c0 5.09 3.29 9.4 7.86 10.92.57.1.78-.25.78-.55 0-.27-.01-1-.02-1.96-3.2.69-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.7 1.25 3.36.95.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.18 1.18.92-.26 1.91-.39 2.89-.39.98 0 1.97.13 2.89.39 2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.18 1.82 1.18 3.08 0 4.42-2.69 5.39-5.26 5.68.41.35.77 1.05.77 2.12 0 1.53-.01 2.76-.01 3.14 0 .3.21.66.79.55 4.57-1.52 7.86-5.83 7.86-10.92C23.5 5.65 18.35.5 12 .5z" />
            </svg>
            <span className="hidden sm:inline">GitHub</span>
          </a>
        </div>
      </footer>
      )}
    </div>
  )
}
