/**
 * Sets, reps and rest for an exercise, by training goal, following the usual strength-and-conditioning guidelines:
 * strength is heavy and low-rep with long rests on the main lifts; muscle is moderate reps, shorter rests, more volume
 * on isolation work; power keeps jumps and fast lifts low-rep and fully rested; general fitness is lighter and higher-rep.
 * Also the order a workout should run in: warmup, jumps and fast lifts, main lifts, accessories, isolation, core, conditioning.
 * Pure functions, no DOM.
 */
import { libraryExercise } from './catalog'
import { needsOf } from './checkin'
import { groupOf, levelOf } from './library'
import type { Item, Unit } from './model'

export type Goal = 'strength' | 'muscle' | 'power' | 'general'
export const GOALS: [Goal, string, string][] = [
  ['strength', 'Strength', 'Heavy, low reps, long rests'],
  ['muscle', 'Muscle', 'Moderate reps, more volume'],
  ['power', 'Power', 'Explosive, fast, fully rested'],
  ['general', 'General fitness', 'Lighter, higher reps'],
]

export type Role = 'warmup' | 'power' | 'main' | 'accessory' | 'isolation' | 'core' | 'conditioning'
const ORDER: Role[] = ['warmup', 'power', 'main', 'accessory', 'isolation', 'core', 'conditioning']

const HEAVY = ['barbell', 'trap-bar', 'rack', 'smith', 'leg-press', 'hack-squat', 'landmine']
const HOLD = /hold|plank|wall sit|\bhang\b|dead hang|isometric|l-?sit|hollow/i
const CARRY = /carry|farmer|suitcase walk|sled/i
const ONE_SIDE = /single.?(leg|arm)|one.?(leg|arm)|alternating|split squat|bulgarian|lunge|step.?up|side plank|copenhagen|pistol|cossack|suitcase|unilateral|lateral bound|skater/i
const INTERVALS = /sprint|interval|repeats|assault|battle|burpee/i

/** What part an exercise plays in a workout, from its group, rating, equipment and how many muscles it works. */
export function roleOf(id: string): Role {
  const group = groupOf(id)
  const lib = libraryExercise(id)
  if (!group || !lib) return 'accessory'
  if (group === 'mobility') return 'warmup'
  if (group === 'jumps') return 'power'
  if (group === 'conditioning') return 'conditioning'
  if (group === 'core') return 'core'
  // Muscles doing at least half the work: one means isolation, several means a compound lift.
  const big = lib.muscles.filter(([, share]) => share >= 0.5).length
  const heavy = needsOf(id).some((g) => HEAVY.includes(g))
  if (big <= 1 || group === 'arms') return 'isolation'
  if (heavy || levelOf(id) === 3 || /pull.?up|chin.?up|\bdips?\b/i.test(lib.name)) return 'main'
  return 'accessory'
}

type Rx = Pick<Item, 'sets' | 'target' | 'unit' | 'rest'>
/** Per goal and role: sets, reps (or seconds), rest in seconds. */
const TABLE: Record<Goal, Record<Role, [sets: number, reps: string, rest: number]>> = {
  strength: { warmup: [1, '8', 15], power: [3, '3', 120], main: [4, '5', 180], accessory: [3, '6-8', 120], isolation: [3, '8-10', 75], core: [3, '8-10', 60], conditioning: [1, '600', 0] },
  muscle: { warmup: [1, '8', 15], power: [3, '3', 90], main: [4, '6-10', 120], accessory: [3, '8-12', 90], isolation: [3, '10-15', 60], core: [3, '12-15', 45], conditioning: [1, '600', 0] },
  power: { warmup: [1, '8', 15], power: [4, '3', 120], main: [4, '3-5', 180], accessory: [3, '6-8', 90], isolation: [2, '10-12', 60], core: [3, '8', 45], conditioning: [6, '20', 90] },
  general: { warmup: [1, '10', 15], power: [2, '5', 60], main: [3, '10-12', 75], accessory: [2, '12-15', 60], isolation: [2, '12-15', 45], core: [2, '12-15', 45], conditioning: [1, '900', 0] },
}

/** Seconds to hold for a hold, by goal. Carries go by yards. */
const HOLD_SECONDS: Record<Goal, string> = { strength: '30', muscle: '40', power: '20', general: '30' }
const CARRY_YARDS: Record<Goal, string> = { strength: '30', muscle: '40', power: '20', general: '40' }

/** The recommended sets, reps and rest for an exercise and a goal. `defaultRest` is used for exercises you made yourself. */
export function prescribe(id: string, goal: Goal, defaultRest = 90): Omit<Item, 'id'> {
  const lib = libraryExercise(id)
  const name = lib?.name ?? ''
  const role = roleOf(id)
  const perSide = ONE_SIDE.test(name)
  if (!lib) return { exercise: id, sets: 3, target: '8', unit: 'reps', perSide: false, rest: defaultRest }
  let [sets, target, rest] = TABLE[goal][role]
  let unit: Unit = 'reps'
  if (role === 'conditioning') {
    unit = 'sec'
    if (INTERVALS.test(name)) [sets, target, rest] = [6, '20', 90]
  } else if (HOLD.test(name)) {
    unit = 'sec'
    target = role === 'warmup' ? '30' : HOLD_SECONDS[goal]
  } else if (CARRY.test(name)) {
    unit = 'yd'
    target = CARRY_YARDS[goal]
  }
  const rx: Rx = { sets, target, unit, rest }
  return { exercise: id, ...rx, perSide }
}

/** Sorts exercises into the order a session should run in, keeping your order within each part. */
export function recommendedOrder(ids: string[]): string[] {
  return ids.map((id, i) => ({ id, i, r: ORDER.indexOf(roleOf(id)) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.id)
}

/** "4 x 5 · 3 min rest" for the review list. */
export function rxLabel(rx: Pick<Item, 'sets' | 'target' | 'unit' | 'perSide' | 'rest'>): string {
  const unit = rx.unit === 'sec' ? 's' : rx.unit === 'yd' ? ' yd' : ''
  const rest = rx.rest >= 120 ? `${rx.rest / 60} min rest` : rx.rest ? `${rx.rest}s rest` : 'no rest'
  return `${rx.sets} x ${rx.target}${unit}${rx.perSide ? ' per side' : ''} · ${rest}`
}
