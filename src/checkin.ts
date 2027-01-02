/**
 * The pre-workout check-in: turns a workout plus today's answers (sore spots, session length, hooping tonight,
 * equipment you can't get to) into today's workout and a list of what changed. Pure functions, no DOM or storage.
 */
import { drillsFor, loads, sameSpot, spotLabel, type Spot } from './body'
import { LIBRARY, libraryExercise } from './catalog'
import library from './data/library.json'
import equipment from './data/equipment.json'
import { EXTRA_EXERCISES } from './seed'
import { uid, type Block, type Item, type Workout } from './model'

export type SessionLength = 'express' | 'full'
export const SESSION_MINUTES: Record<SessionLength, number> = { express: 45, full: 90 }

export interface CheckIn {
  spots: Spot[]
  length: SessionLength
  hoopingTonight: boolean
  /** Equipment ids you can't get to today. */
  unavailable: string[]
  /** Swaps you picked by hand: item id -> exercise id. They win over automatic ones. */
  picks?: Record<string, string>
}

export type ChangeKind = 'added' | 'swapped' | 'removed' | 'fewer-sets' | 'heads-up'
export interface Change {
  kind: ChangeKind
  item?: string
  text: string
}

export interface Plan {
  workout: Workout
  changes: Change[]
  minutes: number
  /** Item ids with a heads-up, so the plan can mark them. */
  flagged: Record<string, string>
}

const GEAR = equipment.gear as Record<string, { label: string; kind: 'grab' | 'station' }>
const NEEDS: Record<string, string[]> = { ...(equipment.needs as Record<string, string[]>), ...Object.fromEntries(EXTRA_EXERCISES.map((e) => [e.id, e.needs])) }
const SWAPS = equipment.swaps as Record<string, string[]>

export const gearLabel = (id: string) => GEAR[id]?.label ?? id
export const needsOf = (exercise: string): string[] => NEEDS[exercise] ?? []
export const swapsOf = (exercise: string): string[] => SWAPS[exercise] ?? []

const JUMP = /jump|hop|bound|depth|plyo|skater|tuck|pogo|landing/i
const LEGS = ['Quads', 'Hamstrings', 'Glutes']

function exerciseName(id: string, names: Record<string, string>) {
  return libraryExercise(id)?.name ?? names[id] ?? id
}

/** Seconds a set takes to do: about 3 s a rep, the hold itself, 1 s a yard; per side counts twice. */
function workSeconds(item: Item): number {
  const n = Number(/\d+(\.\d+)?/.exec(item.target)?.[0] ?? 8)
  const base = item.unit === 'sec' ? n : item.unit === 'yd' ? n : n * 3
  return base * (item.perSide ? 2 : 1)
}

/** Estimated minutes for a workout, rests and a short changeover between exercises included. */
export function estimateMinutes(workout: Workout): number {
  let seconds = 0
  for (const block of workout.blocks) {
    const rounds = Math.max(0, ...block.items.map((i) => i.sets))
    for (const item of block.items) seconds += item.sets * workSeconds(item) + 20
    const last = block.items.at(-1)
    if (last) seconds += Math.max(0, rounds - 1) * last.rest + last.rest
  }
  return Math.round(seconds / 60)
}

/** A block of warmup work: few sets, short rests, or mobility drills. */
function isWarmup(block: Block): boolean {
  return block.items.every((i) => i.rest <= 30 && i.sets <= 2) || block.items.every((i) => libraryExercise(i.exercise) && /stretch|mobil|circle|rotation|rock|swing|hug|cat camel/i.test(libraryExercise(i.exercise)!.name))
}

/** The gear a workout needs, grab-and-go first, each with the exercises that use it. */
export function gearList(workout: Workout, names: Record<string, string> = {}) {
  const map = new Map<string, { id: string; label: string; kind: 'grab' | 'station'; exercises: string[] }>()
  for (const block of workout.blocks) {
    for (const item of block.items) {
      for (const g of needsOf(item.exercise)) {
        const entry = map.get(g) ?? { id: g, label: gearLabel(g), kind: GEAR[g]?.kind ?? 'station', exercises: [] }
        const name = exerciseName(item.exercise, names)
        if (!entry.exercises.includes(name)) entry.exercises.push(name)
        map.set(g, entry)
      }
    }
  }
  return [...map.values()].sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label) : a.kind === 'grab' ? -1 : 1))
}

/** The best replacement that needs none of the missing gear and doesn't load a sore spot, if any. */
export function bestSwap(exercise: string, unavailable: string[], avoid: Spot[] = [], have: string[] = []): string | null {
  const fits = (id: string) => {
    if (id === exercise || needsOf(id).some((g) => unavailable.includes(g))) return false
    const lib = libraryExercise(id)
    return !(lib && avoid.some((s) => loads(s, lib)))
  }
  // Gear already out for this workout beats walking off to find something new.
  const pick = (ids: string[]) => {
    const ok = ids.filter(fits)
    return ok.find((id) => needsOf(id).every((g) => have.includes(g))) ?? ok[0] ?? null
  }
  // With little equipment, the swaps' own swaps (two steps out at most) reach the bodyweight and band versions.
  let ring = swapsOf(exercise)
  for (let step = 0; step < 3 && ring.length; step++) {
    const found = pick(ring)
    if (found) return found
    ring = [...new Set(ring.flatMap(swapsOf))]
  }
  return closest(exercise, fits, have)
}

const GROUP = library.group as Record<string, string>
const LEVEL = library.level as Record<string, number>

/**
 * When no listed swap fits, the library exercise nearest in kind: same group and main muscle, a similar
 * level, gear already out. Never turns a lift into a jump or a warm-up.
 */
function closest(exercise: string, fits: (id: string) => boolean, have: string[]): string | null {
  const source = libraryExercise(exercise)
  const group = GROUP[exercise]
  if (!source || !group) return null
  const share = new Map(source.muscles)
  const main = source.muscles[0]?.[0]
  let best: string | null = null
  let bestScore = -Infinity
  for (const e of LIBRARY) {
    const g = GROUP[e.id]
    if (!g || (g !== group && (g === 'jumps' || g === 'mobility' || g === 'conditioning' || group === 'jumps')) || !fits(e.id)) continue
    const overlap = e.muscles.reduce((sum, [m, w]) => sum + Math.min(w, share.get(m) ?? 0), 0)
    if (overlap < 0.5) continue
    const score = overlap + (g === group ? 1 : 0) + (e.muscles[0]?.[0] === main ? 1 : 0)
      - 0.4 * Math.abs((LEVEL[e.id] ?? 2) - (LEVEL[exercise] ?? 2))
      + (needsOf(e.id).every((x) => have.includes(x)) ? 0.3 : 0)
    if (score > bestScore) { bestScore = score; best = e.id }
  }
  return best
}

export function buildPlan(source: Workout, answers: CheckIn, names: Record<string, string> = {}): Plan {
  const workout: Workout = structuredClone(source)
  const changes: Change[] = []
  const flagged: Record<string, string> = {}
  const painful = answers.spots.filter((s) => s.severity === 'painful')
  const name = (id: string) => exerciseName(id, names)

  // 1. Equipment: hand-picked swaps first, then the best automatic one.
  const have = gearList(source).map((g) => g.id).filter((g) => !answers.unavailable.includes(g))
  for (const block of workout.blocks) {
    for (const item of block.items) {
      const picked = answers.picks?.[item.id]
      const missing = needsOf(item.exercise).filter((g) => answers.unavailable.includes(g))
      const to = picked ?? (missing.length ? bestSwap(item.exercise, answers.unavailable, painful, have) : null)
      if (to && to !== item.exercise) {
        const why = picked ? 'your pick' : `no ${missing.map((g) => gearLabel(g).toLowerCase()).join(' or ')}`
        changes.push({ kind: 'swapped', item: item.id, text: `${name(item.exercise)} → ${name(to)} (${why})` })
        item.exercise = to
      } else if (missing.length) {
        flagged[item.id] = `Needs ${missing.map(gearLabel).join(', ')}. No good swap found.`
        changes.push({ kind: 'heads-up', item: item.id, text: `${name(item.exercise)} needs ${missing.map(gearLabel).join(', ')}, and no good swap was found` })
      }
    }
  }

  // 2. Hooping tonight: half the jump sets, and leave leg lifts a couple of reps short.
  if (answers.hoopingTonight) {
    for (const block of workout.blocks) {
      for (const item of block.items) {
        const lib = libraryExercise(item.exercise)
        const label = lib?.name ?? names[item.exercise] ?? ''
        if (JUMP.test(label)) {
          const sets = Math.max(1, Math.ceil(item.sets / 2))
          if (sets < item.sets) {
            changes.push({ kind: 'fewer-sets', item: item.id, text: `${label}: ${item.sets} → ${sets} sets (hooping tonight)` })
            item.sets = sets
          }
        } else if (lib && lib.muscles[0] && LEGS.includes(lib.muscles[0][0]) && !isWarmup(block)) {
          item.note = [item.note, 'Hooping tonight: stop 2 reps short.'].filter(Boolean).join(' ')
        }
      }
    }
  }

  // 3. Sore spots: drills added after the warmup, and a heads-up on lifts that load the spot.
  const present = new Set(workout.blocks.flatMap((b) => b.items.map((i) => i.exercise)))
  const added: Block[] = []
  for (const spot of answers.spots) {
    for (const drill of drillsFor(spot).slice(0, spot.severity === 'stiff' ? 1 : 2)) {
      if (present.has(drill) || !libraryExercise(drill)) continue
      present.add(drill)
      const item: Item = { id: uid('i'), exercise: drill, sets: 1, target: '8', unit: 'reps', perSide: spot.side != null, rest: 15, note: `Added for ${spotLabel(spot).toLowerCase()}` }
      added.push({ id: uid('b'), items: [item] })
      changes.push({ kind: 'added', item: item.id, text: `${name(drill)} (for ${spotLabel(spot).toLowerCase()})` })
    }
  }
  const firstMain = workout.blocks.findIndex((b) => !isWarmup(b))
  workout.blocks.splice(firstMain < 0 ? workout.blocks.length : firstMain, 0, ...added)

  for (const block of workout.blocks) {
    if (added.includes(block)) continue
    for (const item of block.items) {
      const lib = libraryExercise(item.exercise)
      if (!lib) continue
      const hit = answers.spots.filter((s) => loads(s, lib))
      if (!hit.length) continue
      const worst = hit.find((s) => s.severity === 'painful') ?? hit.find((s) => s.severity === 'sore') ?? hit[0]
      if (worst.severity === 'stiff') continue
      const where = spotLabel(worst).toLowerCase()
      if (worst.severity === 'painful' && item.sets > 1) {
        changes.push({ kind: 'fewer-sets', item: item.id, text: `${lib.name}: ${item.sets} → ${item.sets - 1} sets (${where} hurts)` })
        item.sets -= 1
      }
      flagged[item.id] = `Loads your ${where}. ${worst.severity === 'painful' ? 'Go light, or swap it.' : 'Keep it light if it bothers you.'}`
    }
  }

  // 4. Fit the session: first one set fewer on accessories (from the end), then drop accessories from the end.
  const limit = SESSION_MINUTES[answers.length]
  const isProtected = (block: Block, index: number) => added.includes(block) || isWarmup(block) || index <= firstMain + 2
  let minutes = estimateMinutes(workout)
  for (let i = workout.blocks.length - 1; i >= 0 && minutes > limit; i--) {
    const block = workout.blocks[i]
    if (isProtected(block, i)) continue
    const trimmed = block.items.filter((item) => item.sets > 2)
    if (!trimmed.length) continue
    for (const item of trimmed) item.sets -= 1
    changes.push({ kind: 'fewer-sets', text: `${block.items.map((it) => name(it.exercise)).join(' + ')}: one set fewer (to fit ${limit} min)` })
    minutes = estimateMinutes(workout)
  }
  for (let i = workout.blocks.length - 1; i >= 0 && minutes > limit; i--) {
    const block = workout.blocks[i]
    if (isProtected(block, i)) continue
    changes.push({ kind: 'removed', text: `${block.items.map((it) => name(it.exercise)).join(' + ')} (to fit ${limit} min)` })
    workout.blocks.splice(i, 1)
    minutes = estimateMinutes(workout)
  }

  for (const id of Object.keys(flagged)) {
    if (!workout.blocks.some((b) => b.items.some((i) => i.id === id))) delete flagged[id]
  }
  return { workout, changes, minutes, flagged }
}

/** Adds or updates a sore spot (same part and side replaces it). */
export function upsertSpot(spots: Spot[], spot: Spot): Spot[] {
  return [...spots.filter((s) => !sameSpot(s, spot)), spot]
}
