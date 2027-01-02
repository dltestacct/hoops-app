/**
 * The benchmarks board and milestones on Home. Benchmarks are a fixed set of tests with your best result and an
 * optional target; milestones are preset goals (touch the rim, squat 1.5x body weight) that unlock by themselves.
 * Pure functions, no DOM or storage.
 */
import { e1rm, totalWorkouts } from './dashboard'
import type { Metric, Session } from './model'

export type BenchId = 'vertical' | 'vertical-run' | 'strength' | 'bodyweight' | 'consistency' | 'pushups' | 'balance'

export interface Bench {
  label: string
  /** 'weight' means the user's units. */
  unit: 'in' | 'x' | 'weight' | 'reps' | 'sec' | '/wk'
  higherIsBetter: boolean
  /** Logged by hand (jumps, body weight) or read from your workouts. */
  logged: boolean
  how: string
}

export const BENCHES: Record<BenchId, Bench> = {
  vertical: { label: 'Standing vertical', unit: 'in', higherIsBetter: true, logged: true, how: 'Feet still, jump straight up. Reach minus standing reach.' },
  'vertical-run': { label: 'Running vertical', unit: 'in', higherIsBetter: true, logged: true, how: 'Two or three steps in, jump off one or two feet.' },
  strength: { label: 'Strength for your size', unit: 'x', higherIsBetter: true, logged: false, how: 'Your best squat or trap bar estimate, divided by body weight. From your logged sets.' },
  bodyweight: { label: 'Body weight', unit: 'weight', higherIsBetter: false, logged: true, how: 'Morning, before eating, for the steadiest number.' },
  consistency: { label: 'Workouts a week', unit: '/wk', higherIsBetter: true, logged: false, how: 'Average over the last four weeks.' },
  pushups: { label: 'Push-ups in a set', unit: 'reps', higherIsBetter: true, logged: false, how: 'Your best set of push-ups, from your workouts.' },
  balance: { label: 'Single-leg balance', unit: 'sec', higherIsBetter: true, logged: false, how: 'Your longest single-leg balance, from your workouts.' },
}

export const boardFor = (plays: boolean): BenchId[] =>
  plays ? ['vertical', 'vertical-run', 'strength', 'bodyweight'] : ['consistency', 'bodyweight', 'pushups', 'balance']

const STRENGTH_LIFTS = ['barbell-squat', 'front-squat', 'pause-squat', 'trap-bar-deadlift']
const LIFT_NAMES: Record<string, string> = { 'barbell-squat': 'Barbell Squat', 'front-squat': 'Front Squat', 'pause-squat': 'Pause Squat', 'trap-bar-deadlift': 'Trap Bar Deadlift' }
const DAY = 864e5

const finished = (sessions: Session[]) => sessions.filter((s) => s.endedAt != null).sort((a, b) => a.startedAt - b.startedAt)

/** The best amount in one set of an exercise, per session. */
export function bestAmount(sessions: Session[], exercise: string) {
  return finished(sessions)
    .map((s) => ({ at: s.startedAt, value: Math.max(0, ...s.sets.filter((l) => l.exercise === exercise && l.amount).map((l) => l.amount!)) }))
    .filter((p) => p.value > 0)
}

/** Per session, the best squat or trap bar one-rep estimate. */
export function strengthPoints(sessions: Session[]) {
  return finished(sessions).flatMap((s) => {
    const best = Math.max(0, ...s.sets.filter((l) => STRENGTH_LIFTS.includes(l.exercise) && l.weight && l.amount).map((l) => e1rm(l.weight!, l.amount!)))
    return best ? [{ at: s.startedAt, value: best }] : []
  })
}

export interface BenchValue {
  current: number | null
  first: number | null
  /** A line under the number: which lift it came from, or what's missing. */
  detail?: string
}

const EMPTY: BenchValue = { current: null, first: null }

export function benchValue(id: BenchId, sessions: Session[], metrics: Metric[], now = Date.now()): BenchValue {
  const series = (kind: Metric['kind']) => metrics.filter((x) => x.kind === kind).sort((a, b) => a.at - b.at)
  if (id === 'vertical' || id === 'vertical-run' || id === 'bodyweight') {
    const values = series(id).map((x) => x.value)
    if (!values.length) return EMPTY
    return { current: id === 'bodyweight' ? values[values.length - 1] : Math.max(...values), first: values[0] }
  }
  if (id === 'strength') {
    const weights = series('bodyweight')
    if (!weights.length) return { ...EMPTY, detail: 'Log your body weight to see this.' }
    const weightAt = (at: number) => [...weights].reverse().find((w) => w.at <= at)?.value ?? weights[0].value
    const points = finished(sessions).flatMap((s) => {
      let best = 0, lift = ''
      for (const l of s.sets) {
        if (!STRENGTH_LIFTS.includes(l.exercise) || !l.weight || !l.amount) continue
        const est = e1rm(l.weight, l.amount)
        if (est > best) { best = est; lift = l.exercise }
      }
      return best ? [{ ratio: best / weightAt(s.startedAt), est: best, lift }] : []
    })
    if (!points.length) return { ...EMPTY, detail: 'Log a squat or trap bar set to see this.' }
    const top = points.reduce((a, b) => (b.ratio > a.ratio ? b : a))
    return { current: top.ratio, first: points[0].ratio, detail: `${LIFT_NAMES[top.lift]}, about ${top.est} lb` }
  }
  if (id === 'consistency') {
    const recent = finished(sessions).filter((s) => s.sets.length > 0 && s.startedAt > now - 28 * DAY).length
    return { current: recent / 4, first: null }
  }
  const points = bestAmount(sessions, id === 'pushups' ? 'push-up' : 'single-leg-balance')
  if (!points.length) return EMPTY
  return { current: Math.max(...points.map((p) => p.value)), first: points[0].value }
}

/** How far from your first result to the target, 0 to 1. */
export function targetProgress(v: Pick<BenchValue, 'current' | 'first'>, target: number, higherIsBetter: boolean): number {
  if (v.current == null) return 0
  const start = v.first ?? v.current
  const span = target - start
  if (span === 0 || (higherIsBetter ? v.current >= target : v.current <= target)) return 1
  return Math.max(0, Math.min(1, (v.current - start) / span))
}

export interface Milestone {
  id: string
  title: string
  group: 'Rim' | 'Strength' | 'Consistency' | 'Fitness'
  done: boolean
  progress: number
  /** "5 in to go", or what's needed to start tracking. */
  toGo: string
}

export interface MilestoneInput {
  plays: boolean
  /** Standing reach in inches. */
  reach: number | null
  sessions: Session[]
  metrics: Metric[]
  now?: number
}

/** Rim height is 10 ft; grabbing it takes about 4 in more, a dunk about 6 (more with small hands). */
const RIM = 120

export function milestones({ plays, reach, sessions, metrics, now = Date.now() }: MilestoneInput): Milestone[] {
  const list: Milestone[] = []
  const count = (title: string, id: string, group: Milestone['group'], have: number | null, need: number, unit: string, missing: string) => {
    const done = have != null && have >= need
    list.push({ id, title, group, done, progress: have == null ? 0 : Math.min(1, have / need),
      toGo: done ? 'Done' : have == null ? missing : `${fmt(need - have)} ${unit} to go` })
  }
  const bestJump = Math.max(benchValue('vertical', sessions, metrics).current ?? 0, benchValue('vertical-run', sessions, metrics).current ?? 0) || null
  const pullups = Math.max(0, ...bestAmount(sessions, 'pull-ups').map((p) => p.value), ...bestAmount(sessions, 'chin-ups').map((p) => p.value)) || null
  const workouts = totalWorkouts(sessions)

  if (plays) {
    for (const [id, title, over] of [['touch-rim', 'Touch the rim', 0], ['grab-rim', 'Grab the rim', 4], ['dunk', 'Dunk', 6]] as const) {
      if (reach == null) {
        list.push({ id, title, group: 'Rim', done: false, progress: 0, toGo: 'Add your standing reach in Settings' })
        continue
      }
      const need = RIM + over - reach
      count(title, id, 'Rim', bestJump, need, 'in', 'Log a vertical jump')
    }
    const strength = benchValue('strength', sessions, metrics, now).current
    for (const x of [1.25, 1.5, 2]) count(`Squat ${x}× body weight`, `strength-${x}`, 'Strength', strength, x, '×', 'Log a squat and body weight')
    for (const n of [10, 15]) count(`${n} pull-ups in a row`, `pullups-${n}`, 'Strength', pullups, n, 'reps', 'Log a set of pull-ups')
  } else {
    const pushups = benchValue('pushups', sessions, metrics).current
    const balance = benchValue('balance', sessions, metrics).current
    for (const n of [10, 20]) count(`${n} push-ups in a row`, `pushups-${n}`, 'Fitness', pushups, n, 'reps', 'Log a set of push-ups')
    for (const n of [30, 60]) count(`Balance ${n}s on one leg`, `balance-${n}`, 'Fitness', balance, n, 'sec', 'Log single-leg balance')
  }
  for (const n of [10, 25, 50, 100]) count(`${n} workouts`, `workouts-${n}`, 'Consistency', workouts, n, 'workouts', '')
  return list
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, ''))

/** A benchmark value in its unit: "27 in", "1.6×", "192 lb", "2.5 a week". */
export function formatBench(id: BenchId, v: number, units: string): string {
  const unit = BENCHES[id].unit
  if (unit === 'x') return `${v.toFixed(2).replace(/0$/, '')}×`
  if (unit === '/wk') return `${Number.isInteger(v) ? v : v.toFixed(1)} a week`
  if (unit === 'weight') return `${Math.round(v * 10) / 10} ${units}`
  const r = unit === 'in' ? Math.round(v * 2) / 2 : Math.round(v)
  return `${r} ${unit === 'reps' ? 'reps' : unit}`
}

/** Your latest logged body weight, or null. */
export const latestBodyweight = (metrics: Metric[]): number | null =>
  metrics.filter((m) => m.kind === 'bodyweight').sort((a, b) => b.at - a.at)[0]?.value ?? null
