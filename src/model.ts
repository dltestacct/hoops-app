/** The app's data, and the pure functions that work on it. No DOM, no storage. */

export type Unit = 'reps' | 'sec' | 'yd'
export type Sex = 'male' | 'female'

/** One exercise in a workout. `exercise` is a catalog id, or `custom:<slug>` for one without a 3D demo. */
export interface Item {
  id: string
  exercise: string
  sets: number
  /** A number or a range, as typed: "5", "6-8". */
  target: string
  unit: Unit
  perSide: boolean
  /** Seconds of rest after this item's set, or after the round when it ends a superset. */
  rest: number
  note?: string
}

/** A block is one exercise, or two or more done back to back as a superset. */
export interface Block {
  id: string
  items: Item[]
}

export interface Workout {
  id: string
  name: string
  /** 0 = Sunday … 6 = Saturday. */
  days: number[]
  note?: string
  blocks: Block[]
  updatedAt: number
}

export interface CustomExercise {
  id: string
  name: string
  cues: string
}

export interface SetLog {
  item: string
  exercise: string
  set: number
  weight: number | null
  amount: number | null
  unit: Unit
  at: number
}

export interface Session {
  id: string
  workout: string
  workoutName: string
  startedAt: number
  endedAt: number | null
  sets: SetLog[]
  /** Today's version of the workout after the check-in (swaps, added drills, trims). Older sessions have none. */
  plan?: Workout
  /** What the check-in said, in short: "Left heel sore · Express · Hooping tonight". */
  checkin?: string
  /** The setup picked at the check-in (gym, home...). Older sessions have none. */
  setup?: string
  /** Sauna, steam, hot tub and cold plunge rounds after the workout, in order. */
  recovery?: RecoveryRound[]
}

export type RecoveryKind = 'sauna' | 'steam' | 'hot-tub' | 'cold'
export interface RecoveryRound { kind: RecoveryKind; minutes: number; at: number }

/** A place you train and the equipment it has. Bodyweight work needs nothing, so it is always available. */
export interface Setup {
  id: string
  name: string
  gear: string[]
}

/** A goal on the dashboard: a lift (estimated one-rep max), vertical jump in inches, or body weight. */
export interface GoalTarget {
  id: string
  /** A lift (estimated one-rep max) or a benchmark on the board. */
  kind: 'lift' | 'vertical' | 'vertical-run' | 'bodyweight' | 'strength' | 'consistency' | 'pushups' | 'balance'
  /** For a lift: the exercise id. */
  exercise?: string
  value: number
}

/** A measurement you log yourself: standing or running vertical jump (inches), or body weight. */
export interface Metric {
  kind: 'vertical' | 'vertical-run' | 'bodyweight'
  value: number
  at: number
}

export interface Settings {
  units: 'lb' | 'kg'
  body: Sex
  defaultRest: number
  setups: Setup[]
  /** The setup used last, by id. */
  setup: string
  /** During the basketball season the lower body progresses more slowly. */
  inSeason: boolean
  /** Height as typed, for the profile: 6'1". */
  height: string
  /** Standing reach in inches, for the rim milestones. */
  reach: number | null
  /** Badge levels already celebrated ("workouts:2"), so the finish screen only shows new ones. */
  badgesSeen: string[]
  /** Pickup runs and games you logged on the calendar. */
  activities: Activity[]
  goals: GoalTarget[]
  metrics: Metric[]
  /** The program you're on, if any. */
  program: ActiveProgramRef | null
  /** Plays basketball: shows game days and "Hooping later today?". Off for general fitness. */
  plays: boolean
}

/** Mirrors programs.ts ActiveProgram, kept here so settings stay free of program logic. */
export interface ActiveProgramRef {
  id: string
  weeks: number
  liftDays: number[]
  gameDays: number[]
  startedAt: number
  /** Sessions moved to another day ("w2d1" -> midnight of the new day). */
  moves?: Record<string, number>
}

/** Basketball outside the plan, logged on the calendar. */
export interface Activity { id: string; kind: 'pickup' | 'game'; at: number; minutes?: number }

/** Every equipment id the library knows, so a full gym can start with all of it. */
export const ALL_GEAR = ['barbell', 'ez-bar', 'trap-bar', 'dumbbells', 'kettlebell', 'medicine-ball', 'plate', 'band', 'jump-rope', 'sliders',
  'stability-ball', 'foam-roller', 'ab-wheel', 'dowel', 'backpack', 'wrist-roller', 'battle-ropes', 'bench', 'box', 'pull-up-bar', 'dip-bars',
  'suspension', 'cable', 'smith', 'lat-pulldown', 'leg-press', 'hack-squat', 'leg-extension', 'leg-curl', 'chest-press', 'shoulder-press',
  'row-machine', 'preacher', 'arm-machine', 'ab-machine', 'assist-machine', 'back-extension', 'landmine', 'rack', 'sled', 'rower', 'treadmill',
  'bike', 'elliptical', 'stair-climber', 'ski-erg', 'climber', 'wall', 'pool', 'lower-body-machine', 'anchor']

export const DEFAULT_SETUPS: Setup[] = [
  { id: 'gym', name: 'Gym', gear: [...ALL_GEAR] },
  { id: 'home', name: 'Home', gear: ['band', 'anchor', 'wall', 'ab-wheel'] },
]

export const DEFAULT_SETTINGS: Settings = { units: 'lb', body: 'male', defaultRest: 90, setups: DEFAULT_SETUPS, setup: 'gym', inSeason: true, height: '', reach: null, badgesSeen: [], activities: [], goals: [], metrics: [], program: null, plays: true }

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function uid(prefix = ''): string {
  const random = crypto.getRandomValues(new Uint32Array(2))
  return prefix + Date.now().toString(36) + random[0].toString(36) + random[1].toString(36)
}

/** One set to do in the player. */
export interface Step {
  block: number
  item: Item
  /** 1-based set number of this item. */
  set: number
  /** Letter when the block is a superset: A1, B1… */
  label: string
  /** Seconds to rest after this step; 0 goes straight to the next exercise of a superset. */
  rest: number
}

/**
 * Turns a workout into the order the sets are done in.
 * A superset goes round by round: A1, B1, A2, B2… An item with fewer sets drops out of the later rounds.
 * Rest comes after each round, taken from the last item done in that round. Nothing follows the last set.
 */
export function buildSteps(workout: Workout): Step[] {
  const steps: Step[] = []
  workout.blocks.forEach((block, b) => {
    const items = block.items.filter((i) => i.sets > 0)
    const rounds = Math.max(0, ...items.map((i) => i.sets))
    const superset = items.length > 1
    for (let round = 1; round <= rounds; round++) {
      const inRound = items.filter((i) => i.sets >= round)
      inRound.forEach((item, k) => {
        const letter = String.fromCharCode(65 + items.indexOf(item))
        const last = k === inRound.length - 1
        steps.push({
          block: b,
          item,
          set: round,
          label: superset ? `${letter}${round}` : String(round),
          rest: last ? item.rest : 0,
        })
      })
    }
  })
  if (steps.length) steps[steps.length - 1].rest = 0
  return steps
}

/** "3 x 5", "3 x 20s per side", "2 x 20 yd per side". */
export function formatTarget(item: Pick<Item, 'sets' | 'target' | 'unit' | 'perSide'>): string {
  const unit = item.unit === 'sec' ? 's' : item.unit === 'yd' ? ' yd' : ''
  return `${item.sets} x ${item.target}${unit}${item.perSide ? ' per side' : ''}`
}

/** The first number of a target: "6-8" gives 6. Used to prefill the amount field. */
export function targetNumber(target: string): number | null {
  const match = /\d+(\.\d+)?/.exec(target)
  return match ? Number(match[0]) : null
}

/** The sets logged for an exercise in the most recent finished session that has any. */
export function lastSets(sessions: Session[], exercise: string, before = Infinity): SetLog[] {
  const sorted = [...sessions].filter((s) => s.startedAt < before).sort((a, b) => b.startedAt - a.startedAt)
  for (const session of sorted) {
    const sets = session.sets.filter((s) => s.exercise === exercise)
    if (sets.length) return sets.sort((a, b) => a.set - b.set)
  }
  return []
}

export interface Progress {
  exercise: string
  /** Heaviest weight per session, oldest first. */
  points: { at: number; weight: number }[]
  best: number
  lastAt: number
}

/** Heaviest weight lifted in each session, per exercise. Exercises never done with a weight are left out. */
export function progressByExercise(sessions: Session[]): Progress[] {
  const map = new Map<string, Progress>()
  for (const session of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    const top = new Map<string, number>()
    for (const set of session.sets) {
      if (set.weight == null || set.weight <= 0) continue
      top.set(set.exercise, Math.max(top.get(set.exercise) ?? 0, set.weight))
    }
    for (const [exercise, weight] of top) {
      const p = map.get(exercise) ?? { exercise, points: [], best: 0, lastAt: 0 }
      p.points.push({ at: session.startedAt, weight })
      p.best = Math.max(p.best, weight)
      p.lastAt = session.startedAt
      map.set(exercise, p)
    }
  }
  return [...map.values()].sort((a, b) => b.lastAt - a.lastAt)
}

/** Workouts planned for a weekday, in the order they were made. */
export function workoutsForDay(workouts: Workout[], day: number): Workout[] {
  return workouts.filter((w) => w.days.includes(day))
}

export interface Backup {
  app: 'hoops'
  version: 1
  exportedAt: number
  workouts: Workout[]
  sessions: Session[]
  customExercises: CustomExercise[]
  settings: Settings
}

/** Checks a backup file before anything is replaced. Throws with a message a person can act on. */
export function parseBackup(text: string): Backup {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('This file is not a backup: it is not valid JSON.')
  }
  const b = data as Partial<Backup>
  if (!b || b.app !== 'hoops') throw new Error('This file is not a backup from this app.')
  if (b.version !== 1) throw new Error(`This backup is version ${String(b.version)}, which this app can't read.`)
  for (const key of ['workouts', 'sessions', 'customExercises'] as const) {
    if (!Array.isArray(b[key])) throw new Error(`This backup is damaged: "${key}" is missing.`)
  }
  return {
    app: 'hoops',
    version: 1,
    exportedAt: Number(b.exportedAt) || Date.now(),
    workouts: b.workouts!,
    sessions: b.sessions!,
    customExercises: b.customExercises!,
    settings: { ...DEFAULT_SETTINGS, ...(b.settings ?? {}) },
  }
}

/** Moves an element of a list one place up (-1) or down (+1). Returns a new list. */
export function move<T>(list: T[], index: number, by: -1 | 1): T[] {
  const to = index + by
  if (to < 0 || to >= list.length) return list
  const copy = [...list]
  ;[copy[index], copy[to]] = [copy[to], copy[index]]
  return copy
}

/** Joins a block into the one above it, making or growing a superset. */
export function joinWithAbove(blocks: Block[], index: number): Block[] {
  if (index <= 0 || index >= blocks.length) return blocks
  const copy = blocks.map((b) => ({ ...b, items: [...b.items] }))
  copy[index - 1].items.push(...copy[index].items)
  copy.splice(index, 1)
  return copy
}

/** Takes one item out of a superset into its own block, right after it. */
export function splitItem(blocks: Block[], blockIndex: number, itemIndex: number): Block[] {
  const block = blocks[blockIndex]
  if (!block || block.items.length < 2) return blocks
  const copy = blocks.map((b) => ({ ...b, items: [...b.items] }))
  const [item] = copy[blockIndex].items.splice(itemIndex, 1)
  copy.splice(blockIndex + 1, 0, { id: uid('b'), items: [item] })
  return copy
}

export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60000)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Labels for the editor and preview: single exercises are 1, 2; a pair is 3A, 3B. */
export function blockLabels(blocks: Block[]): string[][] {
  return blocks.map((b, n) => b.items.length > 1 ? b.items.map((_, i) => `${n + 1}${String.fromCharCode(65 + i)}`) : [String(n + 1)])
}

/** Moves one block to another position. Out-of-range positions change nothing. */
export function moveTo<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const copy = [...list]
  const [x] = copy.splice(from, 1)
  copy.splice(to, 0, x)
  return copy
}

/** Adds to every number in a target ("8" → "9", "6-8" → "7-9"), never below 1. Words stay as they are. */
export function stepTarget(target: string, by: number): string {
  return target.replace(/\d+/g, (n) => String(Math.max(1, Number(n) + by)))
}
