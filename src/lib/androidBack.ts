// Android's back gesture / button, in the phone app.
//
// Capacitor's core does nothing with Back: without the App plugin the system
// closes the app, even from inside a page or a sheet. Each open layer is one
// history entry (the SDK's phone layers), so Back takes one entry; with none
// left the app goes to the background instead of closing. The navbar's menus
// and the SDK's dialogs take no history entry, so they are asked first.

import { Capacitor } from '@capacitor/core'
import { closeTopOverlay } from '@unisim/sdk'

export function installAndroidBack(): void {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return
  void import('@capacitor/app').then(({ App }) =>
    App.addListener('backButton', ({ canGoBack }) => {
      if (closeTopOverlay()) return
      if (canGoBack) window.history.back()
      else void App.minimizeApp()
    }),
  )
}

/**
 * A page that loads ON one of the layer stack's entries steps back off them.
 *
 * The entries outlive the page: signing in from a dialog reloads it (the SDK
 * leaves practice mode that way), and so does a refresh with a dialog open.
 * The new page has nothing open and the stack counts from nought, so each
 * entry left behind was a Back that did nothing. Call before the app renders.
 */
export function leaveStaleLayerEntries(): void {
  const state: unknown = window.history.state
  const n = (state as { unisimPhoneLayer?: unknown } | null)?.unisimPhoneLayer
  if (typeof n === 'number' && n > 0) window.history.go(-n)
}
