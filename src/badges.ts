/**
 * Badges: rewards for showing up and getting better. Weekly consistency (hitting your planned days), workout
 * counts, personal records, program progress, and the milestones (rim, strength for your size) folded in.
 * Nothing rewards daily streaks or training through pain. Pure functions, no DOM or storage.
 */
import { benchValue, milestones } from './benchmarks'
import { e1rm, totalWorkouts, weekStart } from './dashboard'
import type { Metric, Session, Workout } from './model'

const DAY = 864e5
const WEEK = 7 * DAY
export const TIER_NAMES = ['Bronze', 'Silver', 'Gold', 'Platinum'] as const

export interface Badge {
  id: string
  title: string
  /** What it's for, in a few words. */
  about: string
  group: 'Consistency' | 'Progress' | 'Rim' | 'Strength' | 'Fitness' | 'Program'
  icon: string
  /** Earned level: 0 not yet, then 1.. for one-off badges (1) or Bronze to Platinum. */
  tier: number
  tiers: number
  tierName?: string
  /** Toward the next level, 0 to 1. */
  progress: number
  toGo: string
}

export interface BadgeInput {
  sessions: Session[]
  workouts: Workout[]
  metrics: Metric[]
  plays: boolean
  reach: number | null
  program: { id: string; startedAt: number; weeks: number } | null
  /** Planned lift days a week (program days, or days your workouts are planned on). */
  liftDays: number[]
  now?: number
  /** Program facts, worked out by the caller: phases finished, and whether the program is complete. */
  phasesDone?: number
  programDone?: boolean
}

const finished = (sessions: Session[]) => sessions.filter((s) => s.endedAt != null && s.sets.length > 0).sort((a, b) => a.startedAt - b.startedAt)

/** The longest run of weeks (Monday to Sunday) with at least `goal` workouts. This week counts once it's met. */
export function bestWeekStreak(sessions: Session[], goal: number, now = Date.now()): number {
  const done = finished(sessions)
  if (!done.length) return 0
  const need = Math.max(1, goal)
  let best = 0, run = 0
  for (let w = weekStart(done[0].startedAt); w <= weekStart(now); w += WEEK) {
    const n = done.filter((s) => s.startedAt >= w && s.startedAt < w + WEEK).length
    if (n >= need) best = Math.max(best, ++run)
    else if (w !== weekStart(now)) run = 0
  }
  return best
}

/** How many times a lift beat its previous best single-rep estimate. */
function personalRecords(sessions: Session[]): number {
  const best = new Map<string, number>()
  let prs = 0
  for (const s of finished(sessions)) {
    const top = new Map<string, number>()
    for (const l of s.sets) if (l.weight && l.amount) top.set(l.exercise, Math.max(top.get(l.exercise) ?? 0, e1rm(l.weight, l.amount)))
    for (const [ex, v] of top) {
      const before = best.get(ex)
      if (before != null && v > before) prs++
      best.set(ex, Math.max(before ?? 0, v))
    }
  }
  return prs
}

const plural = (n: number, word: string) => `${n} more ${word}${n === 1 ? '' : 's'}`

export function badges(input: BadgeInput): Badge[] {
  const { sessions, metrics, plays, reach, now = Date.now() } = input
  const out: Badge[] = []
  const levelled = (id: string, title: string, about: string, group: Badge['group'], icon: string, have: number, steps: number[], unit: string) => {
    const tier = steps.filter((n) => have >= n).length
    const next = steps[tier]
    const from = tier ? steps[tier - 1] : 0
    out.push({ id, title, about, group, icon, tier, tiers: steps.length, tierName: tier ? TIER_NAMES[tier - 1] : undefined,
      progress: next == null ? 1 : Math.max(0, Math.min(1, (have - from) / (next - from))),
      toGo: next == null ? 'Top level' : plural(Math.ceil(next - have), unit) })
  }
  const once = (id: string, title: string, about: string, group: Badge['group'], icon: string, done: boolean, progress: number, toGo: string) =>
    out.push({ id, title, about, group, icon, tier: done ? 1 : 0, tiers: 1, progress: done ? 1 : progress, toGo: done ? 'Earned' : toGo })

  const count = totalWorkouts(sessions)
  once('first', 'First workout', 'Finish your first workout', 'Consistency', 'check', count > 0, 0, 'Finish a workout')
  levelled('consistency', 'On your days', 'Weeks in a row hitting your planned lift days', 'Consistency', 'today',
    bestWeekStreak(sessions, input.liftDays.length || 2, now), [2, 4, 8, 12], 'week')
  levelled('workouts', 'Workouts', 'Workouts finished', 'Consistency', 'list', count, [10, 25, 50, 100], 'workout')
  levelled('prs', 'Personal records', 'Beat your best on a lift', 'Progress', 'trend', personalRecords(sessions), [1, 5, 10, 25], 'record')
  once('smart', 'Trained smart', 'Finish a workout around a sore spot', 'Progress', 'info',
    finished(sessions).some((s) => /sore|painful/i.test(s.checkin ?? '')), 0, 'Tell the check-in when something is sore')
  once('test-day', 'Tested', 'Complete a test day', 'Program', 'chart', finished(sessions).some((s) => /Test day/.test(s.workoutName)), 0, 'Do a program test day')
  if (input.program) {
    levelled('phases', 'Phases', 'Program phases finished', 'Program', 'list', input.phasesDone ?? 0, [1, 2, 3], 'phase')
    once('program', 'Program complete', 'Finish every workout in a program', 'Program', 'check', !!input.programDone, 0, 'Finish your program')
  }

  // The milestones, as badges.
  const ms = milestones({ plays, reach, sessions, metrics, now })
  const fromMilestone = (id: string, title: string, about: string, group: Badge['group'], icon: string, ids: string[]) => {
    const list = ms.filter((m) => ids.includes(m.id))
    if (!list.length) return
    const tier = list.filter((m) => m.done).length
    const next = list.find((m) => !m.done)
    out.push({ id, title, about, group, icon, tier, tiers: list.length, tierName: list.length > 1 && tier ? TIER_NAMES[tier - 1] : undefined,
      progress: next ? next.progress : 1, toGo: next ? `${next.title}: ${next.toGo.toLowerCase()}` : list.length > 1 ? 'Top level' : 'Earned' })
  }
  if (plays) {
    fromMilestone('touch-rim', 'Touch the rim', 'Your reach plus your jump hits 10 feet', 'Rim', 'up', ['touch-rim'])
    fromMilestone('grab-rim', 'Grab the rim', 'About 4 inches over the rim', 'Rim', 'up', ['grab-rim'])
    fromMilestone('dunk', 'Dunk', 'About 6 inches over the rim', 'Rim', 'up', ['dunk'])
    const gain = Math.max(0, ...(['vertical', 'vertical-run'] as const).map((k) => { const v = benchValue(k, sessions, metrics); return v.current != null && v.first != null ? v.current - v.first : 0 }))
    levelled('vertical-gain', 'Jump higher', 'Inches added to your vertical since your first test', 'Progress', 'up', gain, [1, 2, 3, 5], 'inch')
    fromMilestone('strength-ratio', 'Strength for your size', 'Squat 1.25×, 1.5×, then 2× your body weight', 'Strength', 'chart', ['strength-1.25', 'strength-1.5', 'strength-2'])
    fromMilestone('pullups', 'Pull-ups', '10, then 15 in a row', 'Strength', 'up', ['pullups-10', 'pullups-15'])
  } else {
    fromMilestone('pushups', 'Push-ups', '10, then 20 in a row', 'Fitness', 'up', ['pushups-10', 'pushups-20'])
    fromMilestone('balance', 'Balance', '30, then 60 seconds on one leg', 'Fitness', 'check', ['balance-30', 'balance-60'])
  }
  return out
}

/** Each earned level as a key ("workouts:2"), so the finish screen can celebrate only what's new. */
export const badgeKeys = (list: Badge[]) => list.flatMap((b) => Array.from({ length: b.tier }, (_, i) => `${b.id}:${i + 1}`))

export function newBadges(list: Badge[], seen: string[]): { key: string; badge: Badge; tier: number }[] {
  return list.flatMap((b) => Array.from({ length: b.tier }, (_, i) => ({ key: `${b.id}:${i + 1}`, badge: b, tier: i + 1 }))).filter((x) => !seen.includes(x.key))
}
