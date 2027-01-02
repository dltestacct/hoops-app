/**
 * Progression: today's target weight and reps for an exercise, from what was logged before.
 * - Rep range (3 x 8-12): every set at the top of the range means more weight and back to the bottom; otherwise the
 *   same weight and one more rep.
 * - Fixed reps (4 x 5): every set done means more weight; otherwise repeat.
 * - Two misses in a row at the same weight: down 10% to build back up.
 * - Bodyweight: more reps (or seconds, or yards). Jumps and fast lifts stay the same, for quality.
 * Steps: +10 lb lower body and +5 lb upper body on barbells and big machines, +5 lb on dumbbells; in season the lower
 * body goes up 5 lb at a time and leaves a rep or two in the tank. Pure functions, no DOM.
 */
import { needsOf } from './checkin'
import { groupOf } from './library'
import type { Item, Session, SetLog } from './model'
import { roleOf } from './prescribe'

export type Reason = 'first' | 'up' | 'add-rep' | 'repeat' | 'deload' | 'hold'
export interface Projection {
  /** Weight to use, or null for bodyweight or when there is no history. */
  weight: number | null
  /** Reps, seconds or yards to aim for on each set. */
  amount: number
  reason: Reason
  /** One line for the player: why this is the target. */
  text: string
}
export interface ProgressOptions {
  units: 'lb' | 'kg'
  inSeason: boolean
  /** Latest body weight, in the same units. Used only for a first-time starting weight. */
  bodyweight?: number | null
}

/**
 * A cautious first weight as a share of body weight, for 5-8 reps with a couple left in the tank. Dumbbells are per
 * hand. Deliberately light: the progression takes over from the first logged session.
 */
const STARTER: Record<string, number> = {
  'barbell-squat': 0.5, 'front-squat': 0.4, 'trap-bar-deadlift': 0.6, 'barbell-deadlift': 0.6, 'barbell-romanian-deadlift': 0.4,
  'barbell-bench-press': 0.4, 'barbell-overhead-press': 0.25, 'barbell-bent-over-row': 0.35, 'barbell-hip-thrust': 0.5,
  'dumbbell-bench-press': 0.15, 'dumbbell-incline-bench-press': 0.12, 'dumbbell-goblet-squat': 0.15, 'dumbbell-bulgarian-split-squat': 0.08,
  'dumbbell-row-unilateral': 0.15, 'dumbbell-single-arm-row': 0.15, 'dumbbell-romanian-deadlift': 0.15, 'dumbbell-stiff-leg-deadlift': 0.15,
  'standing-dumbbell-overhead-press': 0.08, 'dumbbell-walking-lunges': 0.08, 'kettlebell-swing': 0.15,
}

function starterWeight(exercise: string, bodyweight: number, units: 'lb' | 'kg'): number | null {
  const share = STARTER[exercise]
  if (!share) return null
  const step = units === 'lb' ? 5 : 2.5
  const min = exercise.startsWith('barbell') || exercise.includes('bar-') ? (units === 'lb' ? 45 : 20) : step
  return Math.max(min, Math.round((bodyweight * share) / step) * step)
}

const BIG = ['barbell', 'trap-bar', 'smith', 'rack', 'leg-press', 'hack-squat', 'lower-body-machine', 'sled', 'landmine']
export const isLower = (exercise: string) => ['legs', 'posterior'].includes(groupOf(exercise) ?? '')

/** How much the weight goes up next time. */
export function stepFor(exercise: string, o: ProgressOptions): number {
  const lower = isLower(exercise)
  const big = needsOf(exercise).some((g) => BIG.includes(g))
  const lb = big && lower ? (o.inSeason ? 5 : 10) : 5
  return o.units === 'lb' ? lb : lb / 2
}

/** "6-10" gives 6 and 10; "5" gives 5 and 5. */
export function repRange(target: string): [number, number] {
  const nums = (target.match(/\d+(\.\d+)?/g) ?? []).map(Number)
  if (!nums.length) return [8, 8]
  return [nums[0], nums[1] ?? nums[0]]
}

const round = (w: number, step: number) => Math.max(0, Math.round(w / step) * step)

/** One past session of an exercise: the working weight (used on most sets, heavier on a tie) and the sets. */
interface Past { weight: number | null; sets: SetLog[] }
function history(exercise: string, sessions: Session[]): Past[] {
  return [...sessions]
    .filter((s) => s.endedAt != null)
    .sort((a, b) => b.startedAt - a.startedAt)
    .map((s) => s.sets.filter((l) => l.exercise === exercise))
    .filter((sets) => sets.length > 0)
    .map((sets) => {
      const counts = new Map<number, number>()
      for (const l of sets) if (l.weight) counts.set(l.weight, (counts.get(l.weight) ?? 0) + 1)
      const weight = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null
      return { weight, sets }
    })
}

/** Whether a past session did every set at the working weight for at least `need`. */
function hit(p: Past, sets: number, need: number) {
  const good = p.sets.filter((l) => (p.weight == null || (l.weight ?? 0) >= p.weight) && (l.amount ?? 0) >= need)
  return good.length >= sets
}

export function project(item: Pick<Item, 'exercise' | 'sets' | 'target' | 'unit'>, sessions: Session[], o: ProgressOptions): Projection {
  const [lo, hi] = repRange(item.target)
  const past = history(item.exercise, sessions)
  const u = o.units
  const tank = o.inSeason && isLower(item.exercise) ? ' In season: stop each set a rep or two before you fail.' : ''
  if (!past.length) {
    const start = o.bodyweight ? starterWeight(item.exercise, o.bodyweight, u) : null
    if (start) return { weight: start, amount: lo, reason: 'first', text: `First time: start around ${start} ${u} (from your body weight). Go lighter if you couldn't do 2 more reps.${tank}` }
    return { weight: null, amount: lo, reason: 'first', text: 'First time: pick a weight you could do 2 more reps with.' }
  }
  const [last, before] = past
  if (roleOf(item.exercise) === 'power') {
    const text = item.unit === 'sec'
      ? 'Same time as last time: stay light and quick on your feet.'
      : 'Jumps and fast lifts stay the same: make every rep fast and clean.'
    return { weight: last.weight, amount: lo, reason: 'hold', text }
  }

  // Bodyweight, holds and carries: add reps, seconds or yards.
  if (last.weight == null) {
    const best = Math.max(...last.sets.map((l) => l.amount ?? 0))
    const add = item.unit === 'sec' ? 5 : item.unit === 'yd' ? 10 : 1
    const word = item.unit === 'sec' ? 's' : item.unit === 'yd' ? ' yd' : ' reps'
    if (hit(last, item.sets, hi)) {
      const amount = Math.max(hi, best) + add
      return { weight: null, amount, reason: 'up', text: `You hit every set last time. Aim for ${amount}${word}.` }
    }
    const amount = Math.min(hi, Math.max(lo, best))
    return { weight: null, amount, reason: 'repeat', text: `Aim for ${amount}${word} on every set.` }
  }

  const w = last.weight
  const step = stepFor(item.exercise, o)
  if (hit(last, item.sets, hi)) {
    const weight = w + step
    return { weight, amount: lo, reason: 'up', text: `Up ${step} ${u}: you hit ${item.sets} x ${hi} at ${w} last time.${tank}` }
  }
  // Two misses in a row at the same weight: back off and build again.
  if (before && before.weight === w && !hit(before, item.sets, lo) && !hit(last, item.sets, lo)) {
    const weight = round(w * 0.9, step)
    return { weight, amount: lo, reason: 'deload', text: `Missed ${w} twice in a row: down 10% to ${weight} to build back up.` }
  }
  if (lo < hi) {
    const lowest = Math.min(...last.sets.filter((l) => (l.weight ?? 0) >= w).map((l) => l.amount ?? 0))
    const amount = Math.min(hi, Math.max(lo, lowest + 1))
    return { weight: w, amount, reason: 'add-rep', text: `Same weight, one more rep: aim for ${amount} on every set.${tank}` }
  }
  return { weight: w, amount: lo, reason: 'repeat', text: `Repeat ${w} x ${lo}: finish every set this time.${tank}` }
}

/** "190 x 5" or "12 reps". */
export function projectionLabel(p: Projection, unit: Item['unit'], units: 'lb' | 'kg'): string {
  const word = unit === 'sec' ? 's' : unit === 'yd' ? ' yd' : ''
  return p.weight != null ? `${p.weight} ${units} x ${p.amount}${word}` : `${p.amount}${word || ' reps'}`
}
