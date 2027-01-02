import { describe, expect, it } from 'vitest'
import { badges, bestWeekStreak, newBadges } from '../src/badges'
import type { Metric, Session, SetLog } from '../src/model'

const DAY = 864e5
// A Wednesday at noon, so weeks are easy to reason about.
const NOW = new Date(2027, 1, 17, 12).getTime()
const set = (exercise: string, weight: number | null, amount: number): SetLog => ({ item: exercise, exercise, set: 1, weight, amount, unit: 'reps', at: 0 })
const session = (daysAgo: number, sets: SetLog[] = [set('push-up', null, 10)], extra: Partial<Session> = {}): Session =>
  ({ id: `s${daysAgo}-${Math.random()}`, workout: 'w', workoutName: 'W', startedAt: NOW - daysAgo * DAY, endedAt: NOW - daysAgo * DAY + 3600e3, sets, ...extra })
const base = { workouts: [], metrics: [] as Metric[], plays: true, reach: null, program: null, liftDays: [1, 3, 5], now: NOW }

describe('badges', () => {
  it('weekly consistency counts weeks that hit the planned days, not daily streaks', () => {
    // Mon, Wed, Fri in each of the last 4 full weeks (NOW is a Wednesday).
    const sessions = [0, 1, 2, 3].flatMap((w) => [7 * w + 9, 7 * w + 7, 7 * w + 5].map((d) => session(d)))
    expect(bestWeekStreak(sessions, 3, NOW)).toBe(4)
    const b = badges({ ...base, sessions }).find((x) => x.id === 'consistency')!
    expect(b.tier).toBe(2)
    expect(b.tierName).toBe('Silver')
    expect(b.toGo).toMatch(/4 more weeks/)
  })
  it('workout counts level up at 10, 25, 50 and 100', () => {
    const sessions = Array.from({ length: 27 }, (_, i) => session(i + 1))
    const b = badges({ ...base, sessions }).find((x) => x.id === 'workouts')!
    expect(b.tierName).toBe('Silver')
    expect(b.toGo).toBe('23 more workouts')
  })
  it('a lift personal record earns the first PR badge', () => {
    const sessions = [session(10, [set('barbell-squat', 225, 5)]), session(3, [set('barbell-squat', 235, 5)])]
    expect(badges({ ...base, sessions }).find((x) => x.id === 'prs')!.tier).toBe(1)
  })
  it('vertical gains since the first test level up by the inch', () => {
    const metrics: Metric[] = [{ kind: 'vertical', value: 24, at: NOW - 60 * DAY }, { kind: 'vertical', value: 26.5, at: NOW - DAY }]
    expect(badges({ ...base, sessions: [], metrics }).find((x) => x.id === 'vertical-gain')!.tier).toBe(2)
  })
  it('milestones are folded in: rim goals, strength for your size, pull-ups', () => {
    const ids = badges({ ...base, sessions: [] }).map((x) => x.id)
    expect(ids).toEqual(expect.arrayContaining(['touch-rim', 'dunk', 'strength-ratio', 'pullups']))
  })
  it('non-hoopers get no rim or vertical badges', () => {
    const ids = badges({ ...base, plays: false, sessions: [] }).map((x) => x.id)
    expect(ids).not.toContain('dunk')
    expect(ids).not.toContain('vertical-gain')
    expect(ids).toContain('pushups')
  })
  it('finishing a workout around a sore spot is trained smart', () => {
    const sessions = [session(2, undefined, { checkin: 'Left heel sore · Full' })]
    expect(badges({ ...base, sessions }).find((x) => x.id === 'smart')!.tier).toBe(1)
  })
  it('new badges are the earned tiers not seen yet', () => {
    const all = badges({ ...base, sessions: [session(1)] })
    const fresh = newBadges(all, [])
    expect(fresh.map((x) => x.key)).toContain('first:1')
    expect(newBadges(all, fresh.map((x) => x.key))).toEqual([])
  })
})
