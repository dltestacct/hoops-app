/**
 * Browsing the library to build a workout: the muscle groups, how hard each exercise is, and what a saved setup
 * (Gym, Home) is missing for it, with the swap to use instead. Pure functions, no DOM.
 */
import { libraryExercise } from './catalog'
import { bestSwap, needsOf } from './checkin'
import data from './data/library.json'
import { ALL_GEAR, type Setup, type Workout } from './model'
import { EXTRA_EXERCISES } from './seed'

export type Level = 1 | 2 | 3
export const LEVEL_NAMES: Record<Level, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }

export const GROUPS = data.groups as Record<string, { label: string; blurb: string }>
const GROUP: Record<string, string> = { ...(data.group as Record<string, string>), ...Object.fromEntries(EXTRA_EXERCISES.map((e) => [e.id, e.group])) }
const LEVEL: Record<string, Level> = { ...(data.level as Record<string, Level>), ...Object.fromEntries(EXTRA_EXERCISES.map((e) => [e.id, e.level])) }
const nameOf = (id: string) => libraryExercise(id)?.name ?? EXTRA_EXERCISES.find((e) => e.id === id)?.name ?? id

export const groupOf = (id: string): string | undefined => GROUP[id]
export const levelOf = (id: string): Level | undefined => LEVEL[id]

/** How many exercises each group holds. */
export function groupCounts(): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const g of Object.values(GROUP)) counts[g] = (counts[g] ?? 0) + 1
  return counts
}

/** Equipment a setup doesn't have. */
export const missingFrom = (setup: Setup): string[] => ALL_GEAR.filter((g) => !setup.gear.includes(g))

export interface Choice {
  id: string
  name: string
  level: Level
  needs: string[]
  /** Equipment the setup doesn't have. Empty when it can be done there. */
  missing: string[]
  /** What to do instead at this setup, when something is missing. */
  swap: string | null
}

/** Adding a choice: the exercise itself when the setup has what it needs, otherwise its swap (or itself if none). */
export const pickFor = (c: Choice): string => (c.missing.length && c.swap ? c.swap : c.id)

/** One exercise as seen from a setup: its rating, what's missing there, and the swap. */
export function choiceOf(id: string, setup: Setup): Choice {
  const absent = missingFrom(setup)
  const needs = needsOf(id)
  const missing = needs.filter((x) => absent.includes(x))
  return { id, name: nameOf(id), level: LEVEL[id] ?? 2, needs, missing, swap: missing.length ? bestSwap(id, absent, [], setup.gear) : null }
}

/** One group's exercises for a setup, easy first, then by name. */
export function browse(group: string, setup: Setup, opts: { level?: Level; onlyAvailable?: boolean } = {}): Choice[] {
  const out: Choice[] = []
  for (const [id, g] of Object.entries(GROUP)) {
    if (g !== group) continue
    const level = LEVEL[id]
    if (opts.level && level !== opts.level) continue
    const c = choiceOf(id, setup)
    if (opts.onlyAvailable && c.missing.length) continue
    out.push(c)
  }
  return out.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
}

/** The gear of a workout's exercises that a setup lacks: what the check-in marks as not here. */
export function unavailableAt(setup: Setup, gearIds: string[]): string[] {
  return gearIds.filter((g) => !setup.gear.includes(g))
}

const WARMUP_GROUPS = new Set(['mobility', 'conditioning'])
const liftsOf = (w: Workout) => w.blocks.flatMap((b) => b.items.map((i) => i.exercise)).filter((id) => !WARMUP_GROUPS.has(GROUP[id] ?? ''))

/** How hard a workout is: the average level of its lifts (warm-ups left out). Null when it has none. */
export function workoutLevel(w: Workout): Level | null {
  const levels = liftsOf(w).map((id) => LEVEL[id] ?? 2)
  if (!levels.length) return null
  return Math.max(1, Math.min(3, Math.round(levels.reduce((a, b) => a + b, 0) / levels.length))) as Level
}

/** The picture for a workout: its hardest main lift from the library, else its first exercise. */
export function coverExercise(w: Workout): string | null {
  const all = w.blocks.flatMap((b) => b.items.map((i) => i.exercise))
  const main = liftsOf(w).filter((id) => GROUP[id] !== 'jumps' && GROUP[id] !== 'core' && libraryExercise(id))
  return [...main].sort((a, b) => (LEVEL[b] ?? 0) - (LEVEL[a] ?? 0))[0] ?? all[0] ?? null
}

/** Days until a workout's next planned day, counting today as 0. Unplanned workouts sort last. */
export function daysUntil(days: number[], today: number): number {
  return days.length ? Math.min(...days.map((d) => (d - today + 7) % 7)) : Infinity
}

/** Planned workouts by how soon they come up, then the rest by last edited. */
export function byNextDay<T extends { days: number[]; updatedAt: number }>(list: T[], today: number): T[] {
  return [...list].sort((a, b) => daysUntil(a.days, today) - daysUntil(b.days, today) || b.updatedAt - a.updatedAt)
}
