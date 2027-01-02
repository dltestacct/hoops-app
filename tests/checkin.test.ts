import { describe, expect, it } from 'vitest'
import { classifyTap, drillsFor, loads, spotLabel, type Spot } from '../src/body'
import { libraryExercise } from '../src/catalog'
import { bestSwap, buildPlan, estimateMinutes, gearList, gentlerOptions, needsOf, spotStress, upsertSpot, type CheckIn } from '../src/checkin'
import { groupOf } from '../src/library'
import { ALL_GEAR } from '../src/model'
import { seedWorkouts } from '../src/seed'
import { PROGRAMS, sessionWorkout } from '../src/programs'

const workoutB = () => seedWorkouts().find((w) => w.id === 'w-seed-b')!
const workoutA = () => seedWorkouts().find((w) => w.id === 'w-seed-a')!
const base: CheckIn = { spots: [], length: 'full', hoopingTonight: false, unavailable: [] }
const exercises = (w: ReturnType<typeof workoutB>) => w.blocks.flatMap((b) => b.items.map((i) => i.exercise))

describe('naming a tap on the 3D body', () => {
  it('reads the rig sides the right way round', () => {
    // The rig's L side is the body's right.
    expect(classifyTap('shinL', 0.5, [0, 0, -1])).toEqual({ region: 'calf', side: 'right' })
    expect(classifyTap('shinR', 0.5, [0, 0, 1])).toEqual({ region: 'shin', side: 'left' })
  })
  it('tells joints from muscles by where on the bone the tap is', () => {
    expect(classifyTap('shinR', 0.95, [0, 0, 1]).region).toBe('knee')
    expect(classifyTap('thighR', 0.05, [0, 0, -1]).region).toBe('back-of-knee')
    expect(classifyTap('shinR', 0.05, [0, 0, 1]).region).toBe('ankle')
    expect(classifyTap('fore0L', 0.9, [0, 0, 1]).region).toBe('elbow')
    expect(classifyTap('upperL', 0.9, [0, 0, 1]).region).toBe('shoulder')
  })
  it('splits the thigh and the torso by the way the skin faces', () => {
    expect(classifyTap('thighL', 0.5, [0, 0, 1]).region).toBe('quads')
    expect(classifyTap('thighL', 0.5, [0, 0, -1]).region).toBe('hamstrings')
    expect(classifyTap('thighL', 0.5, [1, 0, 0]).region).toBe('groin') // right thigh, skin facing +x = inside
    expect(classifyTap('chest', 0.2, [0, 0, -1])).toEqual({ region: 'lower-back', side: null })
    expect(classifyTap('chest', 0.8, [0, 0, 1]).region).toBe('chest')
    expect(classifyTap('pelvis', 0.5, [-0.3, 0, -1])).toEqual({ region: 'glutes', side: 'right' })
    expect(classifyTap('footR', 0.5, [0, -1, 0])).toEqual({ region: 'foot', side: 'left' })
  })
  it('goes by the way the skin mostly faces, as seen from a turned view', () => {
    expect(classifyTap('thighL', 0.68, [0.56, -0.05, 0.83]).region).toBe('quads')
    expect(classifyTap('thighR', 0.11, [-0.83, -0.31, -0.47]).region).toBe('knee')
    expect(classifyTap('chest', 0.84, [0.61, 0.51, 0.6])).toEqual({ region: 'shoulder', side: 'left' })
  })
  it('labels spots for people', () => {
    expect(spotLabel({ region: 'foot', side: 'left', zone: 'heel' })).toBe('Left heel')
    expect(spotLabel({ region: 'lower-back', side: null })).toBe('Lower back')
  })
})

describe('sore spots', () => {
  it('picks heel drills for plantar pain', () => {
    expect(drillsFor({ region: 'foot', zone: 'heel' })[0]).toBe('banded-ankle-dorsiflexion-mobilization')
  })
  it('knows which lifts load a spot', () => {
    expect(loads({ region: 'knee' }, libraryExercise('barbell-squat')!)).toBe(true)
    expect(loads({ region: 'foot' }, libraryExercise('box-jump')!)).toBe(true)
    expect(loads({ region: 'knee' }, libraryExercise('pull-ups')!)).toBe(false)
  })
  it('adds drills after the warmup and flags lifts that load the spot', () => {
    const spot: Spot = { region: 'foot', side: 'left', zone: 'heel', severity: 'sore' }
    const plan = buildPlan(workoutB(), { ...base, spots: [spot] })
    const ids = exercises(plan.workout)
    expect(ids).toContain('banded-ankle-dorsiflexion-mobilization')
    // After the six warmup blocks, before the first jump.
    expect(ids.indexOf('banded-ankle-dorsiflexion-mobilization')).toBeLessThan(ids.indexOf('custom:depth-drop-broad-jump'))
    expect(ids.indexOf('banded-ankle-dorsiflexion-mobilization')).toBeGreaterThan(ids.indexOf('glute-bridge'))
    expect(plan.changes.filter((c) => c.kind === 'added' && !c.text.startsWith('Cool-down'))).toHaveLength(2)
  })
  it('takes a set off loaded lifts when it hurts', () => {
    const plan = buildPlan(workoutA(), { ...base, spots: [{ region: 'knee', side: 'right', severity: 'painful' }] })
    const squat = plan.workout.blocks.flatMap((b) => b.items).find((i) => i.exercise === 'barbell-squat')!
    expect(squat.sets).toBe(3)
    expect(plan.flagged[squat.id]).toMatch(/right knee/)
  })
  it('replaces a spot for the same part and side', () => {
    const one = upsertSpot([], { region: 'calf', side: 'left', severity: 'stiff' })
    expect(upsertSpot(one, { region: 'calf', side: 'left', severity: 'painful' })).toEqual([{ region: 'calf', side: 'left', severity: 'painful' }])
  })
})

describe('equipment', () => {
  it('lists what to grab before stations', () => {
    const list = gearList(workoutB())
    const kinds = list.map((g) => g.kind)
    expect(kinds.indexOf('station')).toBeGreaterThan(kinds.lastIndexOf('grab'))
    expect(list.find((g) => g.id === 'cable')!.exercises).toContain('Cable Rope Face Pulls')
  })
  it('swaps out exercises that need missing gear', () => {
    const plan = buildPlan(workoutB(), { ...base, unavailable: ['cable'] })
    const ids = exercises(plan.workout)
    expect(ids).not.toContain('cable-rope-face-pulls')
    expect(ids).toContain('band-high-face-pull')
    expect(ids.some((id) => id.includes('cable'))).toBe(false)
    // The row uses the dumbbells already out for this workout, not a new kettlebell.
    const row = plan.changes.find((c) => c.text.startsWith('Cable Seated Single Arm Row'))!
    expect(row.text).toMatch(/Dumbbell/)
  })
  it('uses a swap you picked by hand', () => {
    const w = workoutB()
    const press = w.blocks.flatMap((b) => b.items).find((i) => i.exercise === 'machine-horizontal-leg-press')!
    const plan = buildPlan(w, { ...base, picks: { [press.id]: 'dumbbell-squat' } })
    expect(exercises(plan.workout)).toContain('dumbbell-squat')
  })
  it('never swaps into something that loads a painful spot', () => {
    const swap = bestSwap('machine-horizontal-leg-press', ['leg-press'], [{ region: 'knee', side: 'left', severity: 'painful' }])
    if (swap) expect(loads({ region: 'knee' }, libraryExercise(swap)!)).toBe(false)
  })
})

describe('session length and game days', () => {
  it('halves jump sets when hooping tonight', () => {
    const plan = buildPlan(workoutA(), { ...base, hoopingTonight: true })
    const broad = plan.workout.blocks.flatMap((b) => b.items).find((i) => i.exercise === 'broad-jump')!
    expect(broad.sets).toBe(2)
  })
  it('fits an express session into 45 minutes and keeps the warmup and main lifts', () => {
    const full = estimateMinutes(workoutA())
    const plan = buildPlan(workoutA(), { ...base, length: 'express' })
    expect(full).toBeGreaterThan(45)
    expect(plan.minutes).toBeLessThanOrEqual(45)
    const ids = exercises(plan.workout)
    expect(ids).toContain('jump-rope')
    expect(ids).toContain('barbell-squat')
    expect(plan.changes.some((c) => c.kind === 'removed' || c.kind === 'fewer-sets')).toBe(true)
    // Trims before it drops, so it doesn't undershoot by much.
    expect(plan.minutes).toBeGreaterThan(35)
  })
  it('leaves a workout alone when nothing applies, apart from a cool-down', () => {
    const plan = buildPlan(workoutB(), base)
    expect(plan.changes.every((c) => c.text.startsWith('Cool-down'))).toBe(true)
    expect(exercises(plan.workout).slice(0, exercises(workoutB()).length)).toEqual(exercises(workoutB()))
  })
  it('a built workout with no warm-up gets a matched warm-up and cool-down', () => {
    const built = { id: 'w', name: 'Mine', days: [], updatedAt: 0, blocks: ['barbell-squat', 'barbell-bench-press', 'pull-ups'].map((exercise, n) =>
      ({ id: `b${n}`, items: [{ id: `i${n}`, exercise, sets: 4, target: '6', unit: 'reps' as const, perSide: false, rest: 120 }] })) }
    const plan = buildPlan(built, base)
    const items = plan.workout.blocks.flatMap((b) => b.items)
    expect(plan.changes.filter((c) => c.text.startsWith('Warm-up')).length).toBe(2)
    expect(items[0].note).toMatch(/Warm-up/)
    const cool = items.filter((i) => /-c\d+$/.test(i.id))
    expect(cool.length).toBe(3)
    expect(items.slice(-3)).toEqual(cool)
  })
  it('a program session already has both, so nothing is added', () => {
    const p = PROGRAMS.find((x) => x.id === 'hooper-athlete')!
    const plan = buildPlan(sessionWorkout(p, 12, 2, 0), base)
    expect(plan.changes.filter((c) => /^(Warm-up|Cool-down)/.test(c.text))).toEqual([])
  })
  it('warm-up and cool-down spare a sore spot', () => {
    const built = { id: 'w', name: 'Legs', days: [], updatedAt: 0, blocks: [{ id: 'b', items: [{ id: 'i', exercise: 'barbell-squat', sets: 4, target: '6', unit: 'reps' as const, perSide: false, rest: 120 }] }] }
    const spot: Spot = { region: 'hip-flexor', side: 'right', severity: 'sore' }
    const plan = buildPlan(built, { ...base, spots: [spot] })
    const added = plan.workout.blocks.flatMap((b) => b.items).filter((i) => /Warm-up|Cool-down/.test(i.note ?? ''))
    for (const i of added) expect(loads(spot, libraryExercise(i.exercise)!)).toBe(false)
  })
})

describe('closest swap when no listed alternative fits', () => {
  const HOME = ['band', 'anchor', 'wall', 'ab-wheel']
  const awayFromHome = ALL_GEAR.filter((g) => !HOME.includes(g))
  it('bench press at home becomes a push-up', () => {
    const swap = bestSwap('barbell-bench-press', awayFromHome, [], HOME)
    expect(swap).toMatch(/push-up/)
    expect(needsOf(swap!).every((g) => HOME.includes(g))).toBe(true)
  })
  it('never swaps a lift for a jump', () => {
    const swap = bestSwap('barbell-bench-press', awayFromHome, [], HOME)
    expect(groupOf(swap!)).not.toBe('jumps')
  })
  it('still prefers the hand-picked swap when one fits', () => {
    expect(bestSwap('barbell-hip-thrust', awayFromHome, [], HOME)).toBe('glute-bridge')
  })
})

describe('gentler options for a sore spot', () => {
  const ball = [{ region: 'foot', side: 'right', zone: 'ball', severity: 'sore' }] as Spot[]
  it('a jump on a sore foot offers hip power without the landing', () => {
    const options = gentlerOptions('vertical-jump', ball)
    expect(options.length).toBeGreaterThanOrEqual(3)
    expect(options).toContain('medicine-ball-throw')
    // Sorted from least to most stress on the sore spot.
    const stress = options.map((id) => spotStress(id, ball))
    expect([...stress].sort((a, b) => a - b)).toEqual(stress)
    for (const id of options) expect(loads(ball[0], libraryExercise(id)!)).toBe(false)
  })
  it('skips options that need gear you said is not here', () => {
    const options = gentlerOptions('vertical-jump', ball, ['medicine-ball', 'kettlebell'])
    expect(options).not.toContain('medicine-ball-throw')
    expect(options).not.toContain('kettlebell-swing')
    expect(options.length).toBeGreaterThan(0)
  })
  it('a picked option replaces the exercise and clears the warning', () => {
    const w = workoutA()
    const jump = w.blocks.flatMap((b) => b.items).find((i) => i.exercise === 'broad-jump')!
    const plan = buildPlan(w, { spots: ball, length: 'full', hoopingTonight: false, unavailable: [], picks: { [jump.id]: 'kettlebell-swing' } })
    const item = plan.workout.blocks.flatMap((b) => b.items).find((i) => i.id === jump.id)!
    expect(item.exercise).toBe('kettlebell-swing')
    expect(plan.flagged[jump.id]).toBeUndefined()
  })
})

describe('skipping an exercise for today', () => {
  it('leaves it out and says so', () => {
    const w = workoutA()
    const jump = w.blocks.flatMap((b) => b.items).find((i) => i.exercise === 'broad-jump')!
    const plan = buildPlan(w, { spots: [], length: 'full', hoopingTonight: false, unavailable: [], skip: [jump.id] })
    expect(plan.workout.blocks.flatMap((b) => b.items).some((i) => i.id === jump.id)).toBe(false)
    expect(plan.changes.some((c) => c.kind === 'removed' && c.text.includes('Broad Jump'))).toBe(true)
  })
})
