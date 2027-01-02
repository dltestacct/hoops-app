/**
 * The pre-workout check-in: turns a workout plus today's answers (sore spots, session length, hooping tonight,
 * equipment you can't get to) into today's workout and a list of what changed. Pure functions, no DOM or storage.
 */
import { drillsFor, loads, sameSpot, spotLabel, stressOn, type Spot } from './body'
import { cooldownFor, warmupFor } from './cooldown'
import { prescribe } from './prescribe'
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
  /** Exercises you chose to leave out today (item ids), usually for a sore spot. */
  skip?: string[]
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

/** Explosive hip work with feet planted: throws, swings, fast hip thrusts. */
const LANDING_FREE_POWER = ['medicine-ball-throw', 'kettlebell-swing', 'barbell-hip-thrust', 'band-pull-through', 'glute-bridge']

/**
 * Up to four alternatives for an exercise that loads a sore spot: its own swaps first (and their swaps), then the
 * library exercises nearest in kind. None loads any of today's spots or needs gear you said isn't here.
 */
export function gentlerOptions(exercise: string, spots: Spot[], unavailable: string[] = [], have: string[] = [], limit = 4): string[] {
  const hurting = spots.filter((s) => s.severity !== 'stiff')
  const ok = (id: string) => {
    if (id === exercise || needsOf(id).some((g) => unavailable.includes(g))) return false
    // A lift never turns into a jump.
    if (GROUP[id] === 'jumps' && GROUP[exercise] !== 'jumps') return false
    const lib = libraryExercise(id)
    return !!lib && !hurting.some((s) => loads(s, lib))
  }
  const picked: string[] = []
  // A jump on a sore foot, ankle or knee: hip power without the landing comes first.
  if (GROUP[exercise] === 'jumps') for (const id of LANDING_FREE_POWER) if (ok(id) && picked.length < limit - 1) picked.push(id)
  const source = libraryExercise(exercise)
  const group = GROUP[exercise]
  const share = new Map(source?.muscles ?? [])
  // How close in kind: shared muscles, same group, similar level, gear already out.
  const relevance = (id: string) => {
    const e = libraryExercise(id)!
    return e.muscles.reduce((sum, [m, w]) => sum + Math.min(w, share.get(m) ?? 0), 0) + (GROUP[id] === group ? 0.6 : 0)
      - 0.3 * Math.abs((LEVEL[id] ?? 2) - (LEVEL[exercise] ?? 2)) + (needsOf(id).every((g) => have.includes(g)) ? 0.2 : 0)
  }
  // The listed swaps, up to three steps out; closer steps win ties.
  const seen = new Map<string, number>()
  let ring = swapsOf(exercise)
  for (let step = 0; step < 3 && ring.length; step++) {
    for (const id of ring) if (!seen.has(id) && ok(id) && !picked.includes(id)) seen.set(id, relevance(id) - 0.3 * step)
    ring = [...new Set(ring.flatMap(swapsOf))]
  }
  for (const [id] of [...seen].sort((a, b) => b[1] - a[1])) if (picked.length < limit) picked.push(id)
  if (picked.length < limit && source && group) {
    const scored = LIBRARY.filter((e) => !picked.includes(e.id) && ok(e.id) && GROUP[e.id] && GROUP[e.id] !== 'mobility' && GROUP[e.id] !== 'conditioning')
      .map((e) => ({ id: e.id, score: relevance(e.id) }))
      // Close in kind: same group, or the same main muscle.
      .filter((x) => x.score >= 0.6 && (GROUP[x.id] === group || libraryExercise(x.id)!.muscles[0]?.[0] === source.muscles[0]?.[0]))
      .sort((a, b) => b.score - a.score)
    for (const x of scored) { if (picked.length >= limit) break; picked.push(x.id) }
  }
  // Least stress on today's sore spots first.
  const stress = (id: string) => Math.max(0, ...hurting.map((x) => stressOn(x, libraryExercise(id)!)))
  return picked.slice(0, limit).map((id, n) => ({ id, n, s: stress(id) })).sort((a, b) => a.s - b.s || a.n - b.n).map((x) => x.id)
}

/** The most an exercise stresses any of today's sore or painful spots, 0 to 1. */
export function spotStress(exercise: string, spots: Spot[]): number {
  const lib = libraryExercise(exercise)
  return lib ? Math.max(0, ...spots.filter((x) => x.severity !== 'stiff').map((x) => stressOn(x, lib))) : 0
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

  // 0. Anything you chose to skip today.
  for (const block of workout.blocks) {
    const gone = block.items.filter((i) => answers.skip?.includes(i.id))
    for (const i of gone) changes.push({ kind: 'removed', text: `${name(i.exercise)} (you skipped it today)` })
    block.items = block.items.filter((i) => !answers.skip?.includes(i.id))
  }
  workout.blocks = workout.blocks.filter((b) => b.items.length)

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
        // A timed hold swapped for a rep exercise (or back) takes the new one's usual target, keeping the sets.
        const rx = prescribe(to, 'general')
        if (rx.unit !== item.unit) Object.assign(item, { unit: rx.unit, target: rx.target, perSide: rx.perSide })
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

  // What the workout had before today's additions: programs and most saved workouts open with a warm-up.
  const hadWarmup = workout.blocks.length > 0 && isWarmup(workout.blocks[0])
  const hadCooldown = workout.blocks.some((b) => b.items.some((i) => /-c\d+$/.test(i.id)))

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

  // 3b. A workout with no warm-up or cool-down gets both, matched to what it works and sparing sore spots.
  const sore = answers.spots.filter((x) => x.severity !== 'stiff')
  const spares = (id: string) => { const lib = libraryExercise(id); return !!lib && !sore.some((x) => loads(x, lib)) }
  const work = workout.blocks.filter((b) => !isWarmup(b)).flatMap((b) => b.items).map((i) => ({ exercise: i.exercise, sets: i.sets }))
  const bookends: Block[] = []
  if (!hadWarmup && work.length) {
    const ids = warmupFor(work, [...present], 2, spares)
    const blocks = ids.map((exercise): Block => ({ id: uid('b'), items: [{ id: uid('i'), exercise, sets: 1, target: '8', unit: 'reps', perSide: false, rest: 15, note: 'Warm-up: easy, full range.' }] }))
    workout.blocks.unshift(...blocks)
    bookends.push(...blocks)
    if (ids.length) changes.push({ kind: 'added', item: blocks[0].items[0].id, text: `Warm-up: ${ids.map(name).join(', ')} (matched to today's lifts)` })
    for (const b of blocks.slice(1)) changes.push({ kind: 'added', item: b.items[0].id, text: `Warm-up: ${name(b.items[0].exercise)}` })
  }
  if (!hadCooldown && work.length) {
    const ids = cooldownFor(work, [...present, ...bookends.map((b) => b.items[0].exercise)], 3, spares)
    ids.forEach((exercise, n) => {
      const block: Block = { id: uid('b'), items: [{ id: `${uid('i')}-c${n}`, exercise, sets: 1, target: '30', unit: 'sec', perSide: false, rest: 10, note: 'Cool-down: easy hold, slow breathing. Each side if one-sided.' }] }
      workout.blocks.push(block)
      bookends.push(block)
      changes.push({ kind: 'added', item: block.items[0].id, text: `Cool-down: ${name(exercise)}` })
    })
  }

  // 4. Fit the session: first one set fewer on accessories (from the end), then drop accessories from the end.
  const limit = SESSION_MINUTES[answers.length]
  const isProtected = (block: Block, index: number) => added.includes(block) || bookends.includes(block) || isWarmup(block) || index <= firstMain + 2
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
