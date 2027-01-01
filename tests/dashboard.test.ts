import { describe, expect, it } from 'vitest'
import { consistency, e1rm, goalProgress, keyLifts, strengthSeries, weekStart, weekTargets } from '../src/dashboard'
import type { Session, Workout } from '../src/model'

const DAY = 864e5
const monday = new Date(2026, 11, 28, 12).getTime() // Mon Dec 28 2026, noon
function s(at: number, sets: [string, number | null, number][]): Session {
  return { id: String(at), workout: 'w', workoutName: 'W', startedAt: at, endedAt: at + 3600e3,
    sets: sets.map(([exercise, weight, amount], i) => ({ item: 'i', exercise, set: i + 1, weight, amount, unit: 'reps' as const, at })) }
}

describe('dashboard numbers', () => {
  it('estimates a max', () => {
    expect(e1rm(200, 5)).toBe(233)
    expect(e1rm(100, 20)).toBe(140)
  })
  it('charts the best set per session', () => {
    const series = strengthSeries([s(monday - 7 * DAY, [['barbell-squat', 185, 5]]), s(monday, [['barbell-squat', 195, 5], ['barbell-squat', 195, 3]])], 'barbell-squat')
    expect(series.map((p) => p.value)).toEqual([e1rm(185, 5), e1rm(195, 5)])
  })
  it('picks main lifts to chart', () => {
    const list = keyLifts([s(1, [['dumbbell-curl', 30, 10], ['barbell-squat', 185, 5]]), s(2, [['dumbbell-curl', 30, 10]])])
    expect(list[0]).toBe('barbell-squat')
  })
  it('counts the week from Monday and the streak of weeks that met the plan', () => {
    expect(new Date(weekStart(monday + 3 * DAY)).getDay()).toBe(1)
    const plan = [{ id: 'a', name: 'A', days: [0, 2], blocks: [], updatedAt: 0 }] as Workout[]
    const sessions = [
      s(monday - 14 * DAY + DAY, [['barbell-squat', 185, 5]]), s(monday - 14 * DAY + 3 * DAY, [['barbell-squat', 185, 5]]),
      s(monday - 7 * DAY + DAY, [['barbell-squat', 185, 5]]), s(monday - 7 * DAY + 2 * DAY, [['barbell-squat', 185, 5]]),
      s(monday + 3600e3, [['barbell-squat', 185, 5]]),
    ]
    expect(consistency(sessions, plan, monday + 2 * DAY)).toEqual({ done: 1, planned: 2, streak: 2 })
    // On a 3-day program, the week's goal is the program's lift days.
    expect(consistency(sessions, plan, monday + 2 * DAY, [0, 3, 5]).planned).toBe(3)
  })
  it("lists this week's targets for main lifts", () => {
    const plan = [{ id: 'a', name: 'A', days: [0], updatedAt: 0, blocks: [{ id: 'b', items: [
      { id: 'i1', exercise: 'barbell-squat', sets: 1, target: '5', unit: 'reps', perSide: false, rest: 180 },
      { id: 'i2', exercise: 'dumbbell-curl', sets: 3, target: '10', unit: 'reps', perSide: false, rest: 60 },
    ] }] }] as Workout[]
    const t = weekTargets(plan, [s(monday - 7 * DAY, [['barbell-squat', 185, 5]])], { units: 'lb', inSeason: false }, monday)
    expect(t).toHaveLength(1)
    expect(t[0].projection.weight).toBe(195)
    expect(t[0].met).toBe(false)
    const done = weekTargets(plan, [s(monday - 7 * DAY, [['barbell-squat', 185, 5]]), s(monday + 3600e3, [['barbell-squat', 195, 5]])], { units: 'lb', inSeason: false }, monday + DAY)
    expect(done[0]).toMatchObject({ met: true })
    expect(done[0].projection.weight).toBe(205)
    // A program's next session feeds targets even with no saved workouts planned.
    const viaProgram = weekTargets([], [], { units: 'lb', inSeason: false }, monday, plan[0])
    expect(viaProgram.map((x) => x.exercise)).toEqual(['barbell-squat'])
  })
  it('tracks goals up (lifts, jumps) and down (body weight)', () => {
    const lift = goalProgress({ id: 'g', kind: 'lift', exercise: 'barbell-squat', value: 300 },
      [s(1, [['barbell-squat', 200, 5]]), s(2, [['barbell-squat', 225, 5]])], [])
    expect(lift.current).toBe(e1rm(225, 5))
    expect(lift.pct).toBeGreaterThan(0.3)
    const weight = goalProgress({ id: 'w', kind: 'bodyweight', value: 180 }, [], [{ kind: 'bodyweight', value: 200, at: 1 }, { kind: 'bodyweight', value: 190, at: 2 }])
    expect(weight).toMatchObject({ current: 190, pct: 0.5, done: false })
    expect(goalProgress({ id: 'v', kind: 'vertical', value: 30 }, [], []).current).toBeNull()
  })
})
