/** Everything is kept on the phone in IndexedDB. Nothing is sent anywhere. */
import { DEFAULT_SETTINGS, type Backup, type CustomExercise, type Session, type Settings, type Workout } from './model'
import { SEED_CUSTOM, EXTRA_EXERCISES, seedWorkouts } from './seed'

type StoreName = 'workouts' | 'sessions' | 'custom' | 'kv'
const STORES: StoreName[] = ['workouts', 'sessions', 'custom', 'kv']

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('hoops', 1)
    request.onupgradeneeded = () => {
      const db = request.result
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: name === 'kv' ? 'key' : 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Storage could not be opened.'))
  })
  return opening
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Saving failed.'))
  })
}

async function all<T>(name: StoreName): Promise<T[]> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const request = db.transaction(name).objectStore(name).getAll()
    request.onsuccess = () => resolve(request.result as T[])
    request.onerror = () => reject(request.error)
  })
}

async function put(name: StoreName, value: unknown): Promise<void> {
  const db = await open()
  const tx = db.transaction(name, 'readwrite')
  tx.objectStore(name).put(value)
  await done(tx)
}

async function remove(name: StoreName, key: string): Promise<void> {
  const db = await open()
  const tx = db.transaction(name, 'readwrite')
  tx.objectStore(name).delete(key)
  await done(tx)
}

async function kvGet<T>(key: string): Promise<T | undefined> {
  const rows = await all<{ key: string; value: T }>('kv')
  return rows.find((r) => r.key === key)?.value
}

export const store = {
  workouts: () => all<Workout>('workouts'),
  saveWorkout: (w: Workout) => put('workouts', w),
  deleteWorkout: (id: string) => remove('workouts', id),

  sessions: () => all<Session>('sessions'),
  saveSession: (s: Session) => put('sessions', s),
  deleteSession: (id: string) => remove('sessions', id),

  custom: () => all<CustomExercise>('custom'),
  saveCustom: (c: CustomExercise) => put('custom', c),

  async settings(): Promise<Settings> {
    return { ...DEFAULT_SETTINGS, ...((await kvGet<Settings>('settings')) ?? {}) }
  },
  saveSettings: (s: Settings) => put('kv', { key: 'settings', value: s }),

  /** The session left open when the app was closed mid-workout. */
  activeSession: () => kvGet<string>('active'),
  setActiveSession: (id: string | null) => put('kv', { key: 'active', value: id }),

  /**
   * Adds the built-in extra exercises on every start. The sample A/B workouts load only for demos and tests
   * (`withSamples`), once: new users start with no workouts.
   */
  async seedOnce(withSamples = false): Promise<void> {
    const have = new Set((await all<CustomExercise>('custom')).map((c) => c.id))
    for (const { id, name, cues } of EXTRA_EXERCISES) if (!have.has(id)) await put('custom', { id, name, cues })
    if (!withSamples || (await kvGet<boolean>('seeded'))) return
    for (const c of SEED_CUSTOM) await put('custom', c)
    for (const w of seedWorkouts()) await put('workouts', w)
    await put('kv', { key: 'seeded', value: true })
  },

  async exportBackup(): Promise<Backup> {
    return {
      app: 'hoops',
      version: 1,
      exportedAt: Date.now(),
      workouts: await all<Workout>('workouts'),
      sessions: await all<Session>('sessions'),
      customExercises: await all<CustomExercise>('custom'),
      settings: await store.settings(),
    }
  },

  /** Replaces everything with the backup, in one transaction: all of it lands or none of it. */
  async importBackup(b: Backup): Promise<void> {
    const db = await open()
    const tx = db.transaction(STORES, 'readwrite')
    for (const name of ['workouts', 'sessions', 'custom'] as const) tx.objectStore(name).clear()
    b.workouts.forEach((w) => tx.objectStore('workouts').put(w))
    b.sessions.forEach((s) => tx.objectStore('sessions').put(s))
    b.customExercises.forEach((c) => tx.objectStore('custom').put(c))
    tx.objectStore('kv').put({ key: 'settings', value: b.settings })
    tx.objectStore('kv').put({ key: 'seeded', value: true })
    await done(tx)
  },
}
