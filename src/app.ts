/** Shared state: one copy of what is stored, reloaded after each change. */
import { exerciseInfo } from './catalog'
import { DEFAULT_SETTINGS, type CustomExercise, type Session, type Settings, type Workout } from './model'
import { store } from './store'

export const state = {
  settings: DEFAULT_SETTINGS as Settings,
  workouts: [] as Workout[],
  sessions: [] as Session[],
  custom: [] as CustomExercise[],
}

export async function reload() {
  const [settings, workouts, sessions, custom] = await Promise.all([store.settings(), store.workouts(), store.sessions(), store.custom()])
  workouts.sort((a, b) => a.id.localeCompare(b.id))
  Object.assign(state, { settings, workouts, sessions, custom })
}

export const info = (exerciseId: string) => exerciseInfo(exerciseId, state.custom)

export function go(hash: string) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'))
  else location.hash = hash
}

/** Something a screen started that must stop when the person leaves it: a timer, a 3D demo, a wake lock. */
const cleanups: (() => void)[] = []
export function onLeave(fn: () => void) {
  cleanups.push(fn)
}
export function leave() {
  while (cleanups.length) {
    try {
      cleanups.pop()!()
    } catch {
      /* A cleanup that fails must not stop the next screen. */
    }
  }
}
