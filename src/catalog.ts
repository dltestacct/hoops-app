import raw from './data/catalog.json'
import type { CustomExercise } from './model'

/** An exercise from the 3D library: id, name, muscles with their share of the work, common mistakes. */
export interface LibraryExercise {
  id: string
  name: string
  muscles: [name: string, share: number][]
  mistakes: [id: string, region: string, label: string][]
}

/** What the app shows for any exercise, from the library or made by the user. */
export interface ExerciseInfo {
  id: string
  name: string
  hasDemo: boolean
  muscles: string[]
  cues: string
}

export const LIBRARY = raw as LibraryExercise[]
const byId = new Map(LIBRARY.map((e) => [e.id, e]))

export const MUSCLE_GROUPS = [...new Set(LIBRARY.flatMap((e) => e.muscles.map(([m]) => m)))].sort()

export function libraryExercise(id: string): LibraryExercise | undefined {
  return byId.get(id)
}

export function exerciseInfo(id: string, custom: CustomExercise[]): ExerciseInfo {
  const lib = byId.get(id)
  if (lib) return { id, name: lib.name, hasDemo: true, muscles: lib.muscles.map(([m]) => m), cues: '' }
  const own = custom.find((c) => c.id === id)
  if (own) return { id, name: own.name, hasDemo: false, muscles: [], cues: own.cues }
  return { id, name: 'Unknown exercise', hasDemo: false, muscles: [], cues: '' }
}

/** Case- and accent-insensitive search on name words, optionally limited to a main muscle. */
export function searchLibrary(query: string, muscle = '', limit = 60): LibraryExercise[] {
  const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const words = fold(query).split(/\s+/).filter(Boolean)
  const hits = LIBRARY.filter((e) => {
    if (muscle && e.muscles[0]?.[0] !== muscle) return false
    const name = fold(e.name)
    return words.every((w) => name.includes(w))
  })
  if (words.length) {
    const first = words[0]
    hits.sort((a, b) => Number(!fold(a.name).startsWith(first)) - Number(!fold(b.name).startsWith(first)) || a.name.length - b.name.length)
  }
  return hits.slice(0, limit)
}
