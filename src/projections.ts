/**
 * Projections: where each benchmark is heading, from your own logged history, and a date for each milestone.
 * Plain statistics on the phone, no server. Pure functions, no DOM or storage.
 *
 * - Lifts and rep counts improve fast at first, then slower: fit y = a + b·ln(1 + days/21), capped at 2% a week,
 *   and halved for lower-body strength in season.
 * - Body weight: smooth the daily swings, then follow the last four weeks in a straight line (at most 1% a week).
 * - Workouts: your pace over the last four weeks.
 * - Vertical jump: a trend needs 3 tests. Before that, a rough range from research averages: structured plyometric
 *   training adds about 5-9% to jump height over 10+ weeks (Markovic 2007; de Villarreal 2009), plus a little for
 *   any weight you lose.
 */
import { BENCHES, bestAmount, milestones, strengthPoints, type BenchId, type Milestone } from './benchmarks'
import { e1rm } from './dashboard'
import type { Metric, Session } from './model'

const DAY = 864e5
const WEEK = 7 * DAY
const TAU = 21

export interface Point { at: number; value: number }

export interface Projection {
  id: BenchId | 'workouts' | 'lift'
  label: string
  history: Point[]
  method: 'trend' | 'rough' | 'none'
  /** The projected value at any time from now on (trend only). */
  at?: (t: number) => number
  atEnd: number | null
  /** For a rough projection: low and high at the horizon. */
  range?: [number, number]
  /** What to log to get a projection. */
  need?: string
  /** "From 18 squat sessions over 6 weeks." */
  basis: string
}

export interface ProjectionInput {
  sessions: Session[]
  metrics: Metric[]
  plays: boolean
  inSeason: boolean
  /** End of your program, or 12 weeks out. */
  horizon: number
  now?: number
}

const weeksText = (ms: number) => { const w = Math.max(1, Math.round(ms / WEEK)); return `${w} week${w === 1 ? '' : 's'}` }

/** Least squares y = a + b·x. */
function fit(xs: number[], ys: number[]) {
  const n = xs.length
  const mx = xs.reduce((a, b) => a + b, 0) / n
  const my = ys.reduce((a, b) => a + b, 0) / n
  let num = 0, den = 0
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2 }
  const b = den ? num / den : 0
  return { a: my - b * mx, b }
}

/** Fast-then-slower growth from a series, starting from the latest value so the line joins your last point. */
function growth(points: Point[], now: number, damp = 1): (t: number) => number {
  const t0 = points[0].at
  const x = (t: number) => Math.log(1 + (t - t0) / DAY / TAU)
  const { b } = fit(points.map((p) => x(p.at)), points.map((p) => p.value))
  const slope = Math.max(0, b) * damp
  const last = points[points.length - 1]
  const start = Math.max(now, last.at)
  return (t: number) => {
    if (t <= start) return last.value
    // Step a day at a time so the weekly cap applies along the way.
    let v = last.value
    for (let d = start; d < t; d += DAY) {
      const step = slope * (x(Math.min(t, d + DAY)) - x(d))
      v += Math.min(step, (v * 0.02) / 7)
    }
    return v
  }
}

/** Straight line through the last four weeks of smoothed points, at most 1% a week either way. */
function linear(points: Point[], now: number): (t: number) => number {
  let ema = points[0].value
  const smooth = points.map((p) => ({ at: p.at, value: (ema = 0.3 * p.value + 0.7 * ema) }))
  const last = smooth[smooth.length - 1]
  const recent = smooth.filter((p) => p.at >= last.at - 28 * DAY)
  const { b } = fit(recent.map((p) => p.at / DAY), recent.map((p) => p.value))
  const cap = (last.value * 0.01) / 7
  const slope = Math.max(-cap, Math.min(cap, b))
  const start = Math.max(now, last.at)
  return (t: number) => last.value + slope * Math.max(0, (t - start) / DAY)
}

const enough = (p: Point[], minDays: number) => p.length >= 3 && p[p.length - 1].at - p[0].at >= minDays * DAY

export function projectAll(input: ProjectionInput): Projection[] {
  const { sessions, metrics, plays, inSeason, horizon, now = Date.now() } = input
  const series = (kind: Metric['kind']) => metrics.filter((x) => x.kind === kind).sort((a, b) => a.at - b.at).map(({ at, value }) => ({ at, value }))
  const span = (p: Point[]) => weeksText(p[p.length - 1].at - p[0].at)
  const out: Projection[] = []

  const weights = series('bodyweight')
  const weightAt = enough(weights, 10) ? linear(weights, now) : null
  out.push(weightAt
    ? { id: 'bodyweight', label: BENCHES.bodyweight.label, history: weights, method: 'trend', at: weightAt, atEnd: weightAt(horizon), basis: `From ${weights.length} weigh-ins over ${span(weights)}.` }
    : { id: 'bodyweight', label: BENCHES.bodyweight.label, history: weights, method: 'none', atEnd: null, need: 'Weigh in at least 3 times over 10 days.', basis: '' })

  const jumps = (kind: 'vertical' | 'vertical-run'): Projection => {
    const label = BENCHES[kind].label
    const pts = series(kind)
    if (pts.length >= 3) {
      const at = growth(pts, now)
      return { id: kind, label, history: pts, method: 'trend', at, atEnd: at(horizon), basis: `From ${pts.length} tests over ${span(pts)}.` }
    }
    if (!pts.length) return { id: kind, label, history: pts, method: 'none', atEnd: null, need: 'Log a jump on a test day or from the Benchmarks card.', basis: '' }
    const best = Math.max(...pts.map((p) => p.value))
    const weeks = Math.max(0, (horizon - now) / WEEK)
    const gain = 0.09 * Math.min(1, weeks / 10)
    // Half the weight you lose, as a share, shows up in the jump; at most 3%.
    const lighter = weightAt && weights.length ? Math.min(1.03, 1 + 0.5 * Math.max(0, weights[weights.length - 1].value / weightAt(horizon) - 1)) : 1
    const high = Math.round(best * (1 + gain) * lighter * 2) / 2
    return { id: kind, label, history: pts, method: 'rough', atEnd: (best + high) / 2, range: [best, high],
      basis: `Rough range from research averages, not your own trend yet. Log ${3 - pts.length} more test${pts.length === 2 ? '' : 's'} for a real trend.` }
  }
  if (plays) out.push(jumps('vertical'), jumps('vertical-run'))

  if (plays) {
    const lifts = strengthPoints(sessions)
    if (enough(lifts, 14) && weightAt) {
      const liftAt = growth(lifts, now, inSeason ? 0.5 : 1)
      const bw = (t: number) => (t <= now ? weights.filter((w) => w.at <= t).at(-1)?.value ?? weights[0].value : weightAt(t))
      const at = (t: number) => liftAt(t) / bw(t)
      const history = lifts.map((p) => ({ at: p.at, value: p.value / bw(p.at) }))
      out.push({ id: 'strength', label: BENCHES.strength.label, history, method: 'trend', at, atEnd: at(horizon),
        basis: `From ${lifts.length} squat or trap bar sessions over ${span(lifts)} and your weight trend${inSeason ? ', at the in-season pace' : ''}.` })
    } else {
      out.push({ id: 'strength', label: BENCHES.strength.label, history: [], method: 'none', atEnd: null, basis: '',
        need: !weightAt ? 'Log a squat or trap bar set, and weigh in at least 3 times over 10 days.' : 'Log squat or trap bar sets on at least 3 days over 2 weeks.' })
    }
  } else {
    for (const [id, exercise] of [['pushups', 'push-up'], ['balance', 'single-leg-balance']] as const) {
      const pts = bestAmount(sessions, exercise)
      const at = enough(pts, 14) ? growth(pts, now) : null
      out.push(at
        ? { id, label: BENCHES[id].label, history: pts, method: 'trend', at, atEnd: at(horizon), basis: `From ${pts.length} sessions over ${span(pts)}.` }
        : { id, label: BENCHES[id].label, history: pts, method: 'none', atEnd: null, need: `Log ${BENCHES[id].label.toLowerCase()} on at least 3 days over 2 weeks.`, basis: '' })
    }
  }

  const done = sessions.filter((s) => s.endedAt != null && s.sets.length > 0).sort((a, b) => a.startedAt - b.startedAt)
  const history = done.map((s, i) => ({ at: s.startedAt, value: i + 1 }))
  const pace = done.filter((s) => s.startedAt > now - 28 * DAY).length / 28
  out.push(pace > 0
    ? { id: 'workouts', label: 'Workouts done', history, method: 'trend', at: (t) => done.length + pace * Math.max(0, (t - now) / DAY), atEnd: done.length + pace * Math.max(0, (horizon - now) / DAY),
      basis: `At your pace of ${(pace * 7).toFixed(1)} a week over the last 4 weeks.` }
    : { id: 'workouts', label: 'Workouts done', history, method: 'none', atEnd: null, need: 'Finish a workout to set a pace.', basis: '' })
  return out
}

/** The first day a projection reaches a value, looking a year ahead. Null when it doesn't at this pace. */
export function etaFor(p: Projection, target: number, higherIsBetter = true, now = Date.now()): number | null {
  if (!p.at) return null
  for (let t = now; t <= now + 365 * DAY; t += DAY) {
    const v = p.at(t)
    if (higherIsBetter ? v >= target : v <= target) return t
  }
  return null
}

export interface MilestoneForecast extends Milestone {
  status: 'done' | 'date' | 'rough' | 'slow' | 'need-data'
  eta?: number
  /** "Around Mar 14", "Possible by the end of your program", "Log a vertical jump". */
  forecast: string
}

const dateText = (t: number) => `Around ${new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`

export function milestoneForecasts(input: ProjectionInput & { reach: number | null }): MilestoneForecast[] {
  const now = input.now ?? Date.now()
  const proj = projectAll(input)
  const byId = (id: Projection['id']) => proj.find((p) => p.id === id)
  const reps = (exercise: string[]) => {
    const pts = exercise.flatMap((e) => bestAmount(input.sessions, e)).sort((a, b) => a.at - b.at)
    return enough(pts, 14) ? growth(pts, now) : null
  }
  const pullAt = reps(['pull-ups', 'chin-ups'])
  const pushAt = byId('pushups')?.at
  const balAt = byId('balance')?.at
  // The better jump for rim goals: running if you have it, else standing.
  const jump = [byId('vertical-run'), byId('vertical')].find((p) => p && p.method !== 'none')

  return milestones({ ...input, now }).map((m): MilestoneForecast => {
    if (m.done) return { ...m, status: 'done', forecast: 'Earned' }
    let at: ((t: number) => number) | undefined
    let need = 0
    const n = Number(m.id.split('-').pop())
    if (m.group === 'Rim') {
      if (input.reach == null) return { ...m, status: 'need-data', forecast: m.toGo }
      need = 120 + (m.id === 'grab-rim' ? 4 : m.id === 'dunk' ? 6 : 0) - input.reach
      if (!jump) return { ...m, status: 'need-data', forecast: 'Log a vertical jump' }
      if (jump.method === 'rough') {
        return { ...m, status: 'rough', forecast: jump.range![1] >= need ? 'Possible by the end of your program (rough)' : 'Not likely by the end of your program (rough)' }
      }
      at = jump.at
    } else if (m.id.startsWith('strength-')) { at = byId('strength')?.at; need = n }
    else if (m.id.startsWith('pullups-')) { at = pullAt ?? undefined; need = n }
    else if (m.id.startsWith('pushups-')) { at = pushAt; need = n }
    else if (m.id.startsWith('balance-')) { at = balAt; need = n }
    else if (m.id.startsWith('workouts-')) { at = byId('workouts')?.at; need = n }
    if (!at) return { ...m, status: 'need-data', forecast: m.group === 'Consistency' ? 'Finish a workout to set a pace' : 'Not enough logged yet' }
    const eta = etaFor({ at } as Projection, need, true, now)
    return eta ? { ...m, status: 'date', eta, forecast: dateText(eta) } : { ...m, status: 'slow', forecast: 'Not within a year at this pace' }
  })
}

/** When projections run to: the end of your program if one is running, else 12 weeks from now. */
export function horizonFor(program: { startedAt: number; weeks: number } | null, now = Date.now()): number {
  const end = program ? program.startedAt + program.weeks * WEEK : 0
  return end > now + WEEK ? end : now + 12 * WEEK
}

/** One lift's estimated one-rep max over time and where it's heading. Needs 3 sessions over 2 weeks for a trend. */
export function projectLift(sessions: Session[], exercise: string, name: string, inSeasonLower: boolean, horizon: number, now = Date.now()): Projection {
  const history = sessions.filter((s) => s.endedAt != null).sort((a, b) => a.startedAt - b.startedAt).flatMap((s) => {
    const best = Math.max(0, ...s.sets.filter((l) => l.exercise === exercise && l.weight && l.amount).map((l) => e1rm(l.weight!, l.amount!)))
    return best ? [{ at: s.startedAt, value: best }] : []
  })
  if (!enough(history, 14)) return { id: 'lift', label: name, history, method: 'none', atEnd: null, need: 'Log it on at least 3 days over 2 weeks for a trend.', basis: '' }
  const at = growth(history, now, inSeasonLower ? 0.5 : 1)
  return { id: 'lift', label: name, history, method: 'trend', at, atEnd: at(horizon), basis: `Best single rep, estimated from ${history.length} sessions over ${weeksText(history[history.length - 1].at - history[0].at)}.` }
}
