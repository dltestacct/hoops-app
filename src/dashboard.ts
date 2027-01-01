/**
 * Numbers for the Home dashboard: strength over time, this week's targets, consistency, and goals.
 * Pure functions, no DOM.
 */
import { libraryExercise } from './catalog'
import type { GoalTarget, Item, Metric, Session, Workout } from './model'
import { roleOf } from './prescribe'
import { project, type ProgressOptions, type Projection } from './progress'

/** Estimated one-rep max (Epley). Sets over 12 reps say little about a max, so they count as 12. */
export const e1rm = (weight: number, reps: number) => Math.round(weight * (1 + Math.min(reps, 12) / 30))

/** Best estimated max per finished session for an exercise, oldest first. */
export function strengthSeries(sessions: Session[], exercise: string): { at: number; value: number }[] {
  return sessions
    .filter((s) => s.endedAt != null)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((s) => {
      const best = Math.max(0, ...s.sets.filter((l) => l.exercise === exercise && l.weight && l.amount).map((l) => e1rm(l.weight!, l.amount!)))
      return { at: s.startedAt, value: best }
    })
    .filter((p) => p.value > 0)
}

/** The lifts worth charting: main lifts first, then the most often logged with weight. */
export function keyLifts(sessions: Session[], limit = 3): string[] {
  const count = new Map<string, number>()
  for (const s of sessions) {
    const seen = new Set(s.sets.filter((l) => l.weight).map((l) => l.exercise))
    seen.forEach((e) => count.set(e, (count.get(e) ?? 0) + 1))
  }
  return [...count.entries()]
    .filter(([e]) => libraryExercise(e))
    .sort((a, b) => Number(roleOf(b[0]) === 'main') - Number(roleOf(a[0]) === 'main') || b[1] - a[1])
    .slice(0, limit)
    .map(([e]) => e)
}

/** Monday 00:00 of the week `at` falls in. */
export function weekStart(at: number): number {
  const d = new Date(at)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

/**
 * Workouts done this week against the plan, and how many weeks in a row met it before this one. With a program
 * active, the plan is its lift days; otherwise the days your saved workouts are planned on.
 */
export function consistency(sessions: Session[], workouts: Workout[], now = Date.now(), liftDays?: number[]) {
  const planned = liftDays?.length ?? workouts.reduce((n, w) => n + w.days.length, 0)
  const goal = Math.max(1, planned)
  const done = (from: number) => sessions.filter((s) => s.endedAt != null && s.sets.length > 0 && s.startedAt >= from && s.startedAt < from + 7 * 864e5).length
  const thisWeek = weekStart(now)
  let streak = 0
  for (let w = thisWeek - 7 * 864e5; done(w) >= goal; w -= 7 * 864e5) streak++
  // This week counts too once its goal is met.
  if (done(thisWeek) >= goal) streak++
  return { done: done(thisWeek), planned: goal, streak }
}

export interface WeekTarget {
  exercise: string
  item: Item
  workout: string
  projection: Projection
  /** Done at least once this week. */
  met: boolean
}

/** The next target for each main lift of the planned workouts, and whether it was done this week. */
export function weekTargets(workouts: Workout[], sessions: Session[], o: ProgressOptions, now = Date.now(), next?: Workout | null): WeekTarget[] {
  const from = weekStart(now)
  const thisWeek = sessions.filter((s) => s.startedAt >= from && s.endedAt != null)
  const out: WeekTarget[] = []
  const seen = new Set<string>()
  // Your program's next session comes first, then saved workouts planned on days of the week.
  for (const w of [...(next ? [next] : []), ...workouts.filter((x) => x.days.length)]) {
    for (const item of w.blocks.flatMap((b) => b.items)) {
      if (seen.has(item.exercise) || roleOf(item.exercise) !== 'main') continue
      seen.add(item.exercise)
      const projection = project(item, sessions, o)
      const met = thisWeek.some((s) => s.sets.some((l) => l.exercise === item.exercise))
      out.push({ exercise: item.exercise, item, workout: w.name, projection, met })
    }
  }
  return out
}

/** Where a goal stands: from the first value logged towards the target. */
export function goalProgress(goal: GoalTarget, sessions: Session[], metrics: Metric[]) {
  let values: number[]
  if (goal.kind === 'lift') values = strengthSeries(sessions, goal.exercise ?? '').map((p) => p.value)
  else values = metrics.filter((m) => m.kind === goal.kind).sort((a, b) => a.at - b.at).map((m) => m.value)
  if (!values.length) return { current: null, start: null, pct: 0, done: false }
  const start = values[0]
  // Lifts and jumps count their best; body weight counts the latest.
  const current = goal.kind === 'bodyweight' ? values[values.length - 1] : Math.max(...values)
  const span = goal.value - start
  const pct = span === 0 ? 1 : Math.max(0, Math.min(1, (current - start) / span))
  const done = span >= 0 ? current >= goal.value : current <= goal.value
  return { current, start, pct: done ? 1 : pct, done }
}

/** Each day of this week (Monday first): sets logged and the workouts done. */
export function weekActivity(sessions: Session[], now = Date.now()) {
  const from = weekStart(now)
  return Array.from({ length: 7 }, (_, i) => {
    const start = from + i * 864e5
    const day = sessions.filter((s) => s.endedAt != null && s.sets.length && s.startedAt >= start && s.startedAt < start + 864e5)
    return { start, sets: day.reduce((n, s) => n + s.sets.length, 0), names: day.map((s) => s.workoutName), today: now >= start && now < start + 864e5 }
  })
}

/** Sets this week per muscle group (by each exercise's main group), most first. */
export function musclesThisWeek(sessions: Session[], groupOf: (id: string) => string | undefined, now = Date.now()) {
  const from = weekStart(now)
  const counts = new Map<string, number>()
  for (const s of sessions) {
    if (s.startedAt < from || s.endedAt == null) continue
    for (const l of s.sets) {
      const g = groupOf(l.exercise)
      if (g && g !== 'mobility') counts.set(g, (counts.get(g) ?? 0) + 1)
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([group, sets]) => ({ group, sets }))
}

/** Workouts finished, ever. */
export const totalWorkouts = (sessions: Session[]) => sessions.filter((s) => s.endedAt != null && s.sets.length > 0).length
