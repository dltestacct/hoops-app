import { describe, expect, it } from 'vitest'
import { benchValue, boardFor, milestones, targetProgress } from '../src/benchmarks'
import type { Metric, Session, SetLog } from '../src/model'

const DAY = 864e5
const NOW = new Date(2027, 0, 20, 12).getTime()
const set = (exercise: string, weight: number | null, amount: number, unit: SetLog['unit'] = 'reps'): SetLog =>
  ({ item: 'i', exercise, set: 1, weight, amount, unit, at: 0 })
const session = (daysAgo: number, sets: SetLog[]): Session =>
  ({ id: `s${daysAgo}`, workout: 'w', workoutName: 'W', startedAt: NOW - daysAgo * DAY, endedAt: NOW - daysAgo * DAY + 3600e3, sets })
const m = (kind: Metric['kind'], value: number, daysAgo: number): Metric => ({ kind, value, at: NOW - daysAgo * DAY })

describe('benchmarks board', () => {
  it('hoopers get jumps and strength; everyone else a simpler set', () => {
    expect(boardFor(true)).toEqual(['vertical', 'vertical-run', 'strength', 'bodyweight'])
    expect(boardFor(false)).toEqual(['consistency', 'bodyweight', 'pushups', 'balance'])
  })
  it('jumps count the best, body weight the latest', () => {
    const metrics = [m('vertical', 24, 30), m('vertical', 27, 10), m('vertical', 26, 1), m('bodyweight', 200, 30), m('bodyweight', 192, 2)]
    expect(benchValue('vertical', [], metrics, NOW)).toMatchObject({ current: 27, first: 24 })
    expect(benchValue('bodyweight', [], metrics, NOW)).toMatchObject({ current: 192, first: 200 })
  })
  it('strength is the best squat or trap bar estimate over body weight', () => {
    const sessions = [session(20, [set('barbell-squat', 225, 5)]), session(3, [set('trap-bar-deadlift', 275, 5)])]
    const v = benchValue('strength', sessions, [m('bodyweight', 200, 1)], NOW)
    // 275 x 5 estimates about 321; over 200 lb that's 1.6x.
    expect(v.current).toBeCloseTo(1.6, 1)
    expect(v.first).toBeCloseTo(1.315, 2)
    expect(v.detail).toBe('Trap Bar Deadlift, about 321 lb')
    expect(benchValue('strength', sessions, [], NOW).current).toBeNull()
  })
  it('push-ups, balance and consistency come from logged sessions', () => {
    const sessions = [session(2, [set('push-up', null, 14), set('push-up', null, 18)]), session(9, [set('single-leg-balance', null, 40, 'sec')])]
    expect(benchValue('pushups', sessions, [], NOW).current).toBe(18)
    expect(benchValue('balance', sessions, [], NOW).current).toBe(40)
    expect(benchValue('consistency', sessions, [], NOW).current).toBe(0.5)
  })
  it('progress to a target runs from your first result', () => {
    expect(targetProgress({ current: 27, first: 24 }, 30, true)).toBeCloseTo(0.5)
    expect(targetProgress({ current: 192, first: 200 }, 185, false)).toBeCloseTo(8 / 15)
    expect(targetProgress({ current: null, first: null }, 30, true)).toBe(0)
  })
})

describe('milestones', () => {
  it('rim goals use standing reach plus your best jump', () => {
    const list = milestones({ plays: true, reach: 96, sessions: [], metrics: [m('vertical', 22, 5), m('vertical-run', 25, 3)], now: NOW })
    const rim = list.find((x) => x.id === 'touch-rim')!
    expect(rim.done).toBe(true)
    const dunk = list.find((x) => x.id === 'dunk')!
    expect(dunk.done).toBe(false)
    expect(dunk.toGo).toBe('5 in to go')
  })
  it('without a reach, rim goals ask for it', () => {
    const rim = milestones({ plays: true, reach: null, sessions: [], metrics: [], now: NOW }).find((x) => x.id === 'touch-rim')!
    expect(rim.toGo).toMatch(/standing reach/i)
  })
  it('non-hoopers get no jump milestones', () => {
    const ids = milestones({ plays: false, reach: null, sessions: [], metrics: [], now: NOW }).map((x) => x.id)
    expect(ids).not.toContain('dunk')
    expect(ids).toContain('pushups-20')
  })
})
