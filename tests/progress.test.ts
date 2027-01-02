import { describe, expect, it } from 'vitest'
import type { Session, SetLog } from '../src/model'
import { project, repRange, stepFor } from '../src/progress'

const lb = { units: 'lb' as const, inSeason: false }
let day = 0
function session(exercise: string, sets: [weight: number | null, amount: number][]): Session {
  day++
  const logs: SetLog[] = sets.map(([weight, amount], i) => ({ item: 'i', exercise, set: i + 1, weight, amount, unit: 'reps', at: day }))
  return { id: `s${day}`, workout: 'w', workoutName: 'W', startedAt: day * 1e6, endedAt: day * 1e6 + 1, sets: logs }
}
const squat = { exercise: 'barbell-squat', sets: 4, target: '5', unit: 'reps' as const }
const bench = { exercise: 'barbell-bench-press', sets: 3, target: '8-10', unit: 'reps' as const }

describe('steps', () => {
  it('adds 10 lb lower and 5 lb upper on barbells, 5 lb lower in season', () => {
    expect(stepFor('barbell-squat', lb)).toBe(10)
    expect(stepFor('barbell-bench-press', lb)).toBe(5)
    expect(stepFor('dumbbell-goblet-squat', lb)).toBe(5)
    expect(stepFor('barbell-squat', { ...lb, inSeason: true })).toBe(5)
    expect(stepFor('barbell-squat', { units: 'kg', inSeason: false })).toBe(5)
  })
  it('reads targets', () => {
    expect(repRange('6-10')).toEqual([6, 10])
    expect(repRange('5')).toEqual([5, 5])
  })
})

describe('projecting the next session', () => {
  it('has no target weight the first time', () => {
    expect(project(squat, [], lb)).toMatchObject({ weight: null, amount: 5, reason: 'first' })
  })
  it('goes up after every set is done', () => {
    const p = project(squat, [session('barbell-squat', [[185, 5], [185, 5], [185, 5], [185, 5]])], lb)
    expect(p).toMatchObject({ weight: 195, amount: 5, reason: 'up' })
  })
  it('repeats after a miss on fixed reps', () => {
    const p = project(squat, [session('barbell-squat', [[195, 5], [195, 5], [195, 4], [195, 3]])], lb)
    expect(p).toMatchObject({ weight: 195, amount: 5, reason: 'repeat' })
  })
  it('drops 10% after two misses in a row at the same weight', () => {
    const miss = () => session('barbell-squat', [[200, 5], [200, 4], [200, 3], [200, 3]])
    const p = project(squat, [miss(), miss()], lb)
    expect(p).toMatchObject({ weight: 180, reason: 'deload' })
  })
  it('adds a rep inside a range, then weight at the top', () => {
    const mid = project(bench, [session('barbell-bench-press', [[155, 9], [155, 8], [155, 8]])], lb)
    expect(mid).toMatchObject({ weight: 155, amount: 9, reason: 'add-rep' })
    const top = project(bench, [session('barbell-bench-press', [[155, 10], [155, 10], [155, 10]])], lb)
    expect(top).toMatchObject({ weight: 160, amount: 8, reason: 'up' })
  })
  it('uses what was really logged, not the old target', () => {
    // Planned 195 but only managed 185 for all sets: next time goes from 185.
    const p = project(squat, [session('barbell-squat', [[185, 5], [185, 5], [185, 5], [185, 5]])], lb)
    expect(p.weight).toBe(195)
  })
  it('adds reps on bodyweight work and holds jumps steady', () => {
    const pullups = { exercise: 'pull-ups', sets: 3, target: '8', unit: 'reps' as const }
    expect(project(pullups, [session('pull-ups', [[null, 8], [null, 8], [null, 8]])], lb)).toMatchObject({ weight: null, amount: 9, reason: 'up' })
    const jumps = { exercise: 'box-jump', sets: 3, target: '3', unit: 'reps' as const }
    expect(project(jumps, [session('box-jump', [[null, 3], [null, 3], [null, 3]])], lb).reason).toBe('hold')
  })
  it('reminds to stop short of failure on lower body in season', () => {
    const p = project(squat, [session('barbell-squat', [[185, 5], [185, 5], [185, 5], [185, 5]])], { ...lb, inSeason: true })
    expect(p.weight).toBe(190)
    expect(p.text).toMatch(/before you fail/)
  })
})

describe('first time with a known body weight', () => {
  const item = (exercise: string) => ({ exercise, sets: 3, target: '5', unit: 'reps' as const })
  it('suggests a cautious start from body weight, rounded to real plates', () => {
    const p = project(item('barbell-squat'), [], { units: 'lb', inSeason: false, bodyweight: 190 })
    expect(p.reason).toBe('first')
    expect(p.weight).toBe(95)
    expect(p.text).toMatch(/body weight/)
  })
  it('never below an empty bar, and dumbbells go per hand', () => {
    expect(project(item('barbell-overhead-press'), [], { units: 'lb', inSeason: false, bodyweight: 120 }).weight).toBe(45)
    expect(project(item('dumbbell-bench-press'), [], { units: 'lb', inSeason: false, bodyweight: 190 }).weight).toBe(30)
    expect(project(item('barbell-squat'), [], { units: 'kg', inSeason: false, bodyweight: 86 }).weight).toBe(42.5)
  })
  it('without a body weight, or for lifts it does not know, it keeps the usual first-time cue', () => {
    expect(project(item('barbell-squat'), [], { units: 'lb', inSeason: false }).weight).toBeNull()
    expect(project(item('cable-rope-face-pulls'), [], { units: 'lb', inSeason: false, bodyweight: 190 }).weight).toBeNull()
  })
})
