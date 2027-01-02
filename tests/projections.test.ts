import { describe, expect, it } from 'vitest'
import { milestoneForecasts, projectAll } from '../src/projections'
import type { Metric, Session, SetLog } from '../src/model'

const DAY = 864e5
const NOW = new Date(2027, 2, 1, 12).getTime()
const set = (exercise: string, weight: number | null, amount: number): SetLog => ({ item: 'i', exercise, set: 1, weight, amount, unit: 'reps', at: 0 })
const session = (daysAgo: number, sets: SetLog[]): Session =>
  ({ id: `s${daysAgo}`, workout: 'w', workoutName: 'W', startedAt: NOW - daysAgo * DAY, endedAt: NOW - daysAgo * DAY + 3600e3, sets })
const m = (kind: Metric['kind'], value: number, daysAgo: number): Metric => ({ kind, value, at: NOW - daysAgo * DAY })

// Six weeks of squats climbing from 225 to 265 for 5, three a week.
const squats = Array.from({ length: 18 }, (_, i) => session(42 - i * 2.4, [set('barbell-squat', 225 + Math.round(i * 40 / 17 / 5) * 5, 5)]))
// A steady cut: 200 down to about 194 over four weeks.
const weighIns = Array.from({ length: 12 }, (_, i) => m('bodyweight', 200 - i * 0.5, 28 - i * 2.4))
const base = { sessions: squats, metrics: weighIns, plays: true, inSeason: false, horizon: NOW + 12 * 7 * DAY, now: NOW }

describe('projections', () => {
  it('strength trends up but slows down, and never beats 2% a week', () => {
    const p = projectAll(base).find((x) => x.id === 'strength')!
    expect(p.method).toBe('trend')
    const last = p.history.at(-1)!.value
    expect(p.atEnd!).toBeGreaterThan(last)
    const weeklyEarly = p.at!(NOW + 7 * DAY) - p.at!(NOW)
    const weeklyLate = p.at!(NOW + 12 * 7 * DAY) - p.at!(NOW + 11 * 7 * DAY)
    expect(weeklyLate).toBeLessThan(weeklyEarly)
    expect(weeklyEarly / last).toBeLessThanOrEqual(0.02 + 1e-9)
  })
  it('in season, lower-body strength projects slower', () => {
    const off = projectAll(base).find((x) => x.id === 'strength')!.atEnd!
    const on = projectAll({ ...base, inSeason: true }).find((x) => x.id === 'strength')!.atEnd!
    expect(on).toBeLessThan(off)
  })
  it('body weight follows the recent trend', () => {
    const p = projectAll(base).find((x) => x.id === 'bodyweight')!
    expect(p.method).toBe('trend')
    expect(p.atEnd!).toBeLessThan(195)
    expect(p.atEnd!).toBeGreaterThan(170)
  })
  it('vertical with fewer than 3 tests is a labelled rough range', () => {
    const p = projectAll({ ...base, metrics: [...weighIns, m('vertical', 26, 20)] }).find((x) => x.id === 'vertical')!
    expect(p.method).toBe('rough')
    expect(p.range![0]).toBe(26)
    expect(p.range![1]).toBeGreaterThan(26)
    expect(p.range![1]).toBeLessThan(26 * 1.15)
  })
  it('not enough data says what to log', () => {
    const p = projectAll({ ...base, sessions: [], metrics: [] }).find((x) => x.id === 'strength')!
    expect(p.method).toBe('none')
    expect(p.need).toMatch(/squat|body weight/i)
  })
  it('milestones get one date, or say why not', () => {
    const f = milestoneForecasts({ ...base, reach: 96 })
    const s125 = f.find((x) => x.id === 'strength-1.25')!
    expect(['done', 'date']).toContain(s125.status)
    const s2 = f.find((x) => x.id === 'strength-2')!
    expect(['date', 'slow']).toContain(s2.status)
    expect(f.find((x) => x.id === 'dunk')!.status).toBe('need-data')
    const w = f.find((x) => x.id === 'workouts-25')!
    expect(w.status).toBe('date')
    expect(w.eta!).toBeGreaterThan(NOW)
  })
})
