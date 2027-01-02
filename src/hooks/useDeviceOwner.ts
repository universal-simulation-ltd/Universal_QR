import { useEffect } from 'react'
import { chooseScopedSessionStorage, isPracticing, peekSharedAccount, useUniversal } from '@unisim/sdk'
import { setDeviceOwner } from '../lib/deviceOwner'

/**
 * Tells lib/deviceOwner.ts who is signed in. Used once, at the root.
 *
 * Until the session has loaded, and offline with a sign-in that is due its
 * refresh (which reads as nobody), the sign-in kept on the device says who it
 * is: a person on a train still has their own work. Signing out empties it.
 *
 * `noAccounts` is not asked: it takes the account rows off the page, but a
 * sign-in the browser already holds is still followed.
 */
export function useDeviceOwner(): void {
  const { config, session, loading } = useUniversal()
  const uid = session?.user && session.user.is_anonymous !== true ? session.user.id : null

  useEffect(() => {
    if (uid) { setDeviceOwner(uid); return }
    if (isPracticing()) { setDeviceOwner(null); return }
    let over = false
    void peekSharedAccount(chooseScopedSessionStorage(config).storage).catch(() => null).then((kept) => {
      if (!over) setDeviceOwner(kept && !kept.anonymous ? kept.id : null)
    })
    return () => { over = true }
  }, [uid, loading, config])
}
