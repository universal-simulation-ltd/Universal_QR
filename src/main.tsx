// Practice mode (SDK 0.274.0+): must run before anything reads storage.
import '@unisim/sdk/practice-boot'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { UniversalProvider, installBoxStyles, installButtonStyles, installTabStyles, isNativeShell } from '@unisim/sdk'
import type { ProductCode } from '@unisim/sdk'
import App from './App'
import { useDeviceOwner } from './hooks/useDeviceOwner'
import { I18nRoot } from './i18n'
import { UsageTracker } from '@unisim/sdk'
import { useQrStore } from './stores/qrStore'
import { installAndroidBack, leaveStaleLayerEntries } from './lib/androidBack'
import './index.css'

leaveStaleLayerEntries()
installAndroidBack()

console.log(`build: ${import.meta.env.VITE_BUILD_SHA}`)

// The suite's key buttons and tray tabs, used as class strings (SDK 0.216,
// BRANDING.md → Buttons, Tabs).
installButtonStyles()
installTabStyles()
// The suite's box marks (BRANDING.md → Boxes), also as class strings
// (u-box u-box--orbit / --key / --frame): the sheet goes in once.
installBoxStyles()

if (import.meta.env.DEV) {
  ;(window as unknown as { __stores: unknown }).__stores = {
    qr: useQrStore
  }
}

// Universal QR generates codes entirely client-side — it never writes to
// Supabase. We mount <UniversalProvider> for the shared navbar, and in
// production point it at the REAL suite project + set cookieDomain so a visitor
// already signed into .unisim.co.uk gets their profile/avatar (and suite-wide
// language choice) in the navbar, consistent with the other apps.
//
// The fallback is the REAL public suite project (publishable anon key — safe to
// ship; RLS is the security boundary). A placeholder fallback left the SDK on a
// dead project when the build lacked VITE_SUPABASE_* env, so the suite session
// never resolved and the navbar showed no profile/avatar. Env vars override.
// `?mockauth=1` swaps the SDK's Supabase client for its offline fixture world
// (demo@example.invalid / offline-demo, org "UNI·SIM Demo"), so the signed-in half of
// this app — the whole Dynamic tab — can be opened and driven with no network
// and no real account. Without it a local dev session only ever sees the
// "Sign in to create dynamic codes" curtain, because sign-in happens on the hub
// and sets its cookie on `.unisim.co.uk`, not on localhost.
//
// ⚠️ Opt-in per page load AND fenced behind `import.meta.env.DEV`, which is
// statically false in every shipped build, so the flag cannot be typed into a
// URL on the live site or in the packaged app. The SDK adds a second guard of
// its own (mockAuth is ignored whenever `cookieDomain` is set).
const mockAuth =
  import.meta.env.DEV && new URLSearchParams(window.location.search).has('mockauth')

const universalConfig = {
  mockAuth,
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL || 'https://rygfxgalojojppxmhddo.supabase.co',
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ5Z2Z4Z2Fsb2pvanBweG1oZGRvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg3NTY4MjUsImV4cCI6MjA5NDMzMjgyNX0.hLy_vt9vY_rdPKF3nL32yAuMCD604E3CH5VM7D7CaNE',
  // 'qr' isn't in the SDK's ProductCode union yet (it predates this app); the
  // value only scopes changelog/usage, neither of which this tool uses.
  product: 'qr' as unknown as ProductCode,
  cookieDomain: import.meta.env.PROD ? '.unisim.co.uk' : undefined,
  // The SDK's anonymous daily open count (0.187.0: once a day, product + kind
  // of device, no identifier) runs on the website only. The phone app
  // (Capacitor) and the desktop app (Electron, the `desktop` build mode, which
  // the phone bundle is also built with) never send it, so the store privacy
  // answers stay "no data".
  openCount: !isNativeShell() && import.meta.env.MODE !== 'desktop',
  // No "Sign in" in the profile menu for a guest (James, 2026-10-26: only
  // where signing in adds little). What needs an account asks for it in
  // place: dynamic codes in the dynamic-code studio, the online store in its
  // dialog. Signed in, the account rows and Sign out are back (SDK 0.205.0).
  signInInMenu: false,
}

// Whose designs are shown.
function DeviceOwner() {
  useDeviceOwner()
  return null
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <UniversalProvider config={universalConfig}>
      <DeviceOwner />
      <UsageTracker />
      {/* Keeps getT() and <html lang> on the suite language (src/i18n). */}
      <I18nRoot>
        <App />
      </I18nRoot>
    </UniversalProvider>
  </React.StrictMode>
)
