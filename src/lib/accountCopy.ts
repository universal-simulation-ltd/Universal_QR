// One copy per account of a thing being worked on: the code in the studio. An
// account with no copy of its own yet sees everybody's, and has its own
// from its first change; everybody's stays as it was. See lib/deviceOwner.ts.
import { deviceOwner, onDeviceOwner } from './deviceOwner.ts'

export const accountKey = (key: string, who: string | null | undefined): string => (who ? `${key}:${who}` : key)

/** What is kept for whoever is here. Throws what localStorage throws. */
export function readCopy(key: string): string | null {
  return localStorage.getItem(accountKey(key, deviceOwner())) ?? localStorage.getItem(key)
}

export function writeCopy(key: string, text: string): void {
  localStorage.setItem(accountKey(key, deviceOwner()), text)
}

interface Bench {
  key: string
  /** Put the kept copy on the screen. */
  show: () => void
  /** Keep what is on the screen. False when the browser would not. */
  save: () => boolean
  /**
   * Somebody worked on this signed out and then signed in: it stays on the
   * screen. Put the account's own kept copy somewhere else before it is written
   * over; false when that failed. Left out, the account's copy is shown instead.
   */
  setAside?: () => boolean
  /** In that same case: bring over what only the account's own copy has. */
  join?: () => void
  /** On screen for another reason than being the kept copy (a shared link). */
  stays?: () => boolean
}

/** Keeps a store with whoever is signed in. Returns what to call after each change. */
export function followOwner({ key, show, save, setAside, join, stays }: Bench): () => void {
  // Outlives the page being left to sign in, and goes with the tab.
  const flag = `${key}:signed-out-work`
  let was = deviceOwner()
  let touched = false
  let waiting = false
  let inTheWay = false
  let kept = true

  const mark = (on: boolean) => {
    try {
      if (on) sessionStorage.setItem(flag, '1')
      else sessionStorage.removeItem(flag)
    } catch {
      // Storage switched off: signing in by leaving the page shows the account's copy.
    }
  }
  const marked = () => {
    try { return sessionStorage.getItem(flag) === '1' } catch { return false }
  }

  const changed = () => {
    touched = true
    const me = deviceOwner()
    waiting = me === undefined
    if (waiting) return
    if (me === null && setAside) mark(true)
    if (inTheWay && setAside && !setAside()) { kept = false; return }
    inTheWay = false
    kept = save()
  }

  onDeviceOwner(() => {
    const before = was
    const me = deviceOwner()
    was = me
    const working = waiting || Boolean(me && setAside && (before === undefined ? marked() : before === null && touched))
    if (me) mark(false)
    inTheWay = working && Boolean(me)
    if (inTheWay) join?.()
    if (waiting) return changed()
    if (working) return
    // A change the browser would not keep is on the screen and nowhere else.
    if (!kept || (stays?.() && !touched)) return
    touched = false
    show()
  })

  return changed
}
