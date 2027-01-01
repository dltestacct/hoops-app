/**
 * Programs: multi-week plans in phases (base, strength, power, then a lighter test week) that stretch or shrink to the
 * length you pick, scheduled on your lift days and kept clear of the day before a game. Each session is an ordinary
 * workout, so the check-in, equipment swaps and progression all work on it. Pure functions, no DOM.
 */
import { libraryExercise } from './catalog'
import { groupOf } from './library'
import type { Block, Item, Session, Workout } from './model'
import { prescribe, recommendedOrder, type Goal } from './prescribe'

export interface DayTemplate {
  name: string
  /** Heavy lower-body days stay off the day before a game. */
  lower: boolean
  exercises: string[]
}
export interface Phase {
  name: string
  goal: Goal
  /** Share of the program, before the last (test) week. */
  share: number
}
export interface Program {
  id: string
  name: string
  section: 'Basketball' | 'Home' | 'General fitness'
  blurb: string
  weeks: { min: number; max: number; default: number }
  days: DayTemplate[]
  phases: Phase[]
  /** A first and last session that measures where you are. */
  benchmark?: DayTemplate
  /** The setup it is written for: the check-in swaps from there. */
  setup: 'gym' | 'home'
}

const WARM_LOWER = ['90-90-hip-switches', 'leg-swings-front-to-back', 'glute-bridge']
const WARM_UPPER = ['arm-circles-front-back', 'open-book-rotation']
const WARM_HINGE = ['hip-circles', 'spiderman-stretch']

const BASE_STRENGTH_POWER: Phase[] = [
  { name: 'Base', goal: 'muscle', share: 0.36 },
  { name: 'Strength', goal: 'strength', share: 0.36 },
  { name: 'Power', goal: 'power', share: 0.28 },
]

export const PROGRAMS: Program[] = [
  {
    id: 'hooper-athlete', name: 'Hooper Athlete', section: 'Basketball', setup: 'gym',
    blurb: 'Three lift days for jumping higher, moving faster and staying healthy. Base, then strength, then power.',
    weeks: { min: 3, max: 16, default: 12 },
    phases: BASE_STRENGTH_POWER,
    benchmark: { name: 'Benchmark', lower: false, exercises: ['jump-rope', 'vertical-jump', 'broad-jump', 'push-up', 'front-plank-on-elbows'] },
    days: [
      { name: 'Lower power', lower: true, exercises: [...WARM_LOWER, 'box-jump', 'broad-jump', 'barbell-squat', 'dumbbell-bulgarian-split-squat', 'eccentric-nordic-assisted', 'single-leg-standing-calf-raise', 'pallof-press'] },
      { name: 'Upper strength', lower: false, exercises: [...WARM_UPPER, 'medicine-ball-throw', 'barbell-bench-press', 'pull-ups', 'single-arm-landmine-press', 'dumbbell-row-unilateral', 'cable-rope-face-pulls', 'dead-bug'] },
      { name: 'Hinge and single leg', lower: true, exercises: [...WARM_HINGE, 'skater-bound', 'pogo-hops', 'trap-bar-deadlift', 'dumbbell-reverse-lunge', 'barbell-hip-thrust', 'copenhagen-plank', 'dumbbell-suitcase-carry'] },
    ],
  },
  {
    id: 'vertical-jump', name: 'Vertical Jump', section: 'Basketball', setup: 'gym',
    blurb: 'Jumps, strength and springy ankles to add inches. Jumps come first while you are fresh.',
    weeks: { min: 3, max: 12, default: 8 },
    phases: BASE_STRENGTH_POWER,
    benchmark: { name: 'Benchmark', lower: false, exercises: ['jump-rope', 'vertical-jump', 'broad-jump', 'single-leg-hop'] },
    days: [
      { name: 'Jump and squat', lower: true, exercises: [...WARM_LOWER, 'pogo-hops', 'box-jump', 'barbell-squat', 'single-leg-standing-calf-raise', 'tibialis-raise'] },
      { name: 'Bound and hinge', lower: true, exercises: [...WARM_HINGE, 'bounds', 'single-leg-hop', 'barbell-romanian-deadlift', 'bulgarian-split-squat', 'dead-bug'] },
      { name: 'Elastic and hips', lower: false, exercises: ['jump-rope', 'leg-swings-front-to-back', 'skater-bound', 'barbell-hip-thrust', 'nordic-hamstring-curl', 'pallof-press'] },
    ],
  },
  {
    id: 'in-season', name: 'In-season Maintenance', section: 'Basketball', setup: 'gym',
    blurb: 'Two short full-body days that keep your strength through the season without tired legs on game day.',
    weeks: { min: 3, max: 16, default: 8 },
    phases: [{ name: 'Maintain', goal: 'strength', share: 1 }],
    days: [
      { name: 'Full body A', lower: true, exercises: ['90-90-hip-switches', 'arm-circles-front-back', 'box-jump', 'trap-bar-deadlift', 'dumbbell-bench-press', 'pull-ups', 'dead-bug'] },
      { name: 'Full body B', lower: false, exercises: ['hip-circles', 'open-book-rotation', 'broad-jump', 'dumbbell-goblet-split-squat', 'single-arm-landmine-press', 'dumbbell-row-unilateral', 'pallof-press'] },
    ],
  },
  {
    id: 'home-calisthenics', name: 'Home Calisthenics', section: 'Home', setup: 'home',
    blurb: 'Bodyweight, bands and the ab wheel. No bar needed.',
    weeks: { min: 3, max: 12, default: 6 },
    phases: [{ name: 'Build', goal: 'muscle', share: 0.6 }, { name: 'Push', goal: 'strength', share: 0.4 }],
    days: [
      { name: 'Legs and core', lower: true, exercises: ['leg-swings-front-to-back', 'glute-bridge', 'pogo-hops', 'band-squat', 'bulgarian-split-squat', 'single-leg-glute-bridge', 'wall-sit', 'custom:ab-wheel-rollout'] },
      { name: 'Push and pull', lower: false, exercises: ['arm-circles-front-back', 'open-book-rotation', 'push-up', 'band-row', 'band-overhead-press', 'diamond-push-ups', 'dead-bug'] },
      { name: 'Athletic', lower: false, exercises: ['jump-rope', '90-90-hip-switches', 'skater-bound', 'bodyweight-reverse-lunge', 'band-romanian-deadlift', 'elbow-side-plank', 'custom:ab-wheel-rollout'] },
    ],
  },
  {
    id: 'general-60', name: 'General Fitness 60+', section: 'General fitness', setup: 'home',
    blurb: 'Strength, balance and easy cardio for staying strong and steady. Gentle and simple.',
    weeks: { min: 3, max: 16, default: 8 },
    phases: [{ name: 'Get going', goal: 'general', share: 0.5 }, { name: 'Build', goal: 'general', share: 0.5 }],
    days: [
      { name: 'Legs and balance', lower: true, exercises: ['seated-ankle-circles', 'bodyweight-box-squat', 'bodyweight-step-up', 'glute-bridge', 'single-leg-balance', 'bird-dog'] },
      { name: 'Upper and core', lower: false, exercises: ['arm-circles-front-back', 'incline-push-up', 'band-row', 'band-overhead-press', 'dead-bug', 'wall-sit'] },
    ],
  },
]

export const programById = (id: string) => PROGRAMS.find((p) => p.id === id)

export interface WeekPlan {
  week: number
  phase: string
  goal: Goal
  /** 1 for the first week of a phase, rising: more sets as the phase goes on. */
  ramp: number
  test: boolean
}

/**
 * Lays the phases over the chosen number of weeks. The last week is a lighter test week; very short
 * programs drop the first phase rather than squeeze every phase into a week.
 */
export function planWeeks(p: Program, weeks: number): WeekPlan[] {
  const total = Math.max(p.weeks.min, Math.min(p.weeks.max, Math.round(weeks)))
  const testWeek = total >= 3 && p.phases.length > 1
  const working = total - (testWeek ? 1 : 0)
  let phases = p.phases
  while (phases.length > working) phases = phases.slice(1)
  const shareSum = phases.reduce((a, ph) => a + ph.share, 0)
  // Every phase gets at least a week; the rest goes by share, largest remainders first.
  const raw = phases.map((ph) => (ph.share / shareSum) * working)
  const alloc = raw.map((r) => Math.max(1, Math.floor(r)))
  let left = working - alloc.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0])
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) alloc[order[k][1]]++
  for (let k = alloc.length - 1; left < 0; k = (k - 1 + alloc.length) % alloc.length) if (alloc[k] > 1) { alloc[k]--; left++ }
  const out: WeekPlan[] = []
  phases.forEach((ph, i) => {
    for (let r = 1; r <= alloc[i]; r++) out.push({ week: out.length + 1, phase: ph.name, goal: ph.goal, ramp: r, test: false })
  })
  if (testWeek) {
    const last = phases[phases.length - 1]
    out.push({ week: out.length + 1, phase: 'Test', goal: last.goal, ramp: 0, test: true })
  }
  return out
}

/** Sets for a week: the goal's sets, one more from the third week of a phase, one fewer in the test week. */
function setsFor(base: number, plan: WeekPlan, role: string) {
  if (role === 'warmup') return base
  if (plan.test) return Math.max(1, base - 1)
  return plan.ramp >= 3 ? base + 1 : base
}

/** One session of a program as a workout, with sets and reps for that week's phase. */
export function sessionWorkout(p: Program, weeks: number, week: number, day: number, defaultRest = 90): Workout {
  const plan = planWeeks(p, weeks)
  const wk = plan[Math.max(0, Math.min(plan.length - 1, week - 1))]
  const isBench = !!p.benchmark && ((week === 1 && day === 0) || (wk.test && day === 0))
  const template = isBench ? p.benchmark! : p.days[day % p.days.length]
  const ordered = recommendedOrder(template.exercises.filter((id) => libraryExercise(id) || id.startsWith('custom:')))
  const blocks: Block[] = ordered.map((exercise, i) => {
    const rx = prescribe(exercise, wk.goal, defaultRest)
    const role = groupOf(exercise) === 'mobility' ? 'warmup' : 'work'
    const item: Item = { ...rx, id: `${p.id}-w${week}d${day}-${i}`, sets: isBench ? Math.min(rx.sets, 3) : setsFor(rx.sets, wk, role) }
    return { id: `${item.id}-b`, items: [item] }
  })
  return {
    id: `prog:${p.id}:w${week}d${day}`,
    name: `${p.name} · Week ${week} · ${isBench ? 'Test day' : template.name}`,
    days: [], blocks, updatedAt: 0,
    note: isBench ? 'Test day: measures where you are. Log your vertical jump on Home, and go all out on each test.' : `${wk.phase} phase${wk.test ? ': lighter week, then retest' : ''}`,
  }
}

/** Your program: which one, how long, which days you lift and play, and when it started. */
export interface ActiveProgram {
  id: string
  weeks: number
  /** 0 = Sunday … 6 = Saturday. */
  liftDays: number[]
  gameDays: number[]
  startedAt: number
}

/** Which template goes on which lift day: heavy lower days avoid the day before a game when they can. */
export function schedule(p: Program, liftDays: number[], gameDays: number[]): { day: number; template: number }[] {
  const days = [...liftDays].sort((a, b) => a - b)
  const templates = p.days.map((_, i) => i)
  const slots = days.map((day, k) => ({ day, template: templates[k % templates.length] }))
  const beforeGame = (d: number) => gameDays.includes((d + 1) % 7)
  for (const slot of slots) {
    if (!beforeGame(slot.day) || !p.days[slot.template].lower) continue
    const swap = slots.find((o) => o !== slot && !p.days[o.template].lower && !beforeGame(o.day))
      ?? slots.find((o) => o !== slot && !beforeGame(o.day) && !(p.days[slot.template].lower && beforeGame(o.day)))
    if (swap) [slot.template, swap.template] = [swap.template, slot.template]
  }
  return slots
}

/** Sessions of the program you finished, by week and day. */
export function doneSessions(a: ActiveProgram, sessions: Session[]): Set<string> {
  const prefix = `prog:${a.id}:`
  return new Set(sessions.filter((s) => s.endedAt != null && s.workout.startsWith(prefix) && s.startedAt >= a.startedAt && s.sets.length > 0)
    .map((s) => s.workout.slice(prefix.length)))
}

/** The next session to do: the first one not done, in order. Null when the program is complete. */
export function nextSession(a: ActiveProgram, sessions: Session[]): { week: number; day: number } | null {
  const p = programById(a.id)
  if (!p) return null
  const done = doneSessions(a, sessions)
  const perWeek = Math.max(1, Math.min(a.liftDays.length || p.days.length, 7))
  const weeks = planWeeks(p, a.weeks).length
  for (let w = 1; w <= weeks; w++) {
    for (let d = 0; d < perWeek; d++) if (!done.has(`w${w}d${d}`)) return { week: w, day: d }
  }
  return null
}

/** How far along you are: sessions done of the total, and the week you're in. */
export function programProgress(a: ActiveProgram, sessions: Session[]) {
  const p = programById(a.id)!
  const perWeek = Math.max(1, Math.min(a.liftDays.length || p.days.length, 7))
  const total = planWeeks(p, a.weeks).length * perWeek
  const done = doneSessions(a, sessions).size
  const next = nextSession(a, sessions)
  return { done, total, pct: total ? done / total : 0, week: next?.week ?? planWeeks(p, a.weeks).length, complete: next == null }
}

/** For a session: which program template it uses, honoring the schedule order. */
export function dayTemplateIndex(p: Program, a: ActiveProgram, day: number): number {
  const slots = schedule(p, a.liftDays.length ? a.liftDays : p.days.map((_, i) => i + 1), a.gameDays)
  return slots[day % slots.length]?.template ?? day % p.days.length
}

/** The workout for your next session, with the schedule's template choice. */
export function nextWorkout(a: ActiveProgram, sessions: Session[], defaultRest = 90): Workout | null {
  const p = programById(a.id)
  const next = nextSession(a, sessions)
  if (!p || !next) return null
  const w = sessionWorkout({ ...p, days: p.days.map((_, i) => p.days[dayTemplateIndex(p, a, i)]) }, a.weeks, next.week, next.day, defaultRest)
  return { ...w, id: `prog:${p.id}:w${next.week}d${next.day}` }
}
