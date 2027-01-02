import { describe, expect, it } from 'vitest'
import { dayKey, monthGrid, plannedSessions, toIcs } from '../src/calendar'
import { PROGRAMS } from '../src/programs'
import type { ActiveProgramRef, Session } from '../src/model'

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).getTime()
// Program started Monday Jan 4, 2027, lifting Mon/Wed/Fri, games Tuesday.
const a: ActiveProgramRef = { id: 'hooper-athlete', weeks: 6, liftDays: [1, 3, 5], gameDays: [2], startedAt: at(2027, 0, 4, 9) }
const done = (y: number, m: number, d: number, workout: string): Session =>
  ({ id: `s${d}`, workout, workoutName: 'W', startedAt: at(y, m, d, 18), endedAt: at(y, m, d, 19), sets: [{ item: 'i', exercise: 'x', set: 1, weight: 1, amount: 1, unit: 'reps', at: 0 }] })

describe('calendar', () => {
  it('lays program sessions on their weekdays, week by week', () => {
    const plan = plannedSessions(a, PROGRAMS.find((p) => p.id === a.id)!, [], at(2027, 0, 4, 8))
    expect(plan.length).toBe(6 * 3)
    expect(plan.slice(0, 3).map((x) => new Date(x.date).getDay())).toEqual([1, 3, 5])
    expect(dayKey(plan[3].date)).toBe(dayKey(at(2027, 0, 11)))
  })
  it('a moved session shows on its new day', () => {
    const moved = { ...a, moves: { w1d1: at(2027, 0, 7, 0) } }
    const plan = plannedSessions(moved, PROGRAMS.find((p) => p.id === a.id)!, [], at(2027, 0, 4, 8))
    expect(dayKey(plan.find((x) => x.key === 'w1d1')!.date)).toBe(dayKey(at(2027, 0, 7)))
  })
  it('starting on a Saturday puts week 1 on the coming lift days, not last week', () => {
    const sat = { ...a, startedAt: at(2027, 0, 2, 9) }
    const plan = plannedSessions(sat, PROGRAMS.find((p) => p.id === a.id)!, [], at(2027, 0, 2, 10))
    expect(dayKey(plan[0].date)).toBe(dayKey(at(2027, 0, 4)))
  })
  it('a missed day pushes the plan back instead of skipping a workout', () => {
    const plan = plannedSessions(a, PROGRAMS.find((p) => p.id === a.id)!, [], at(2027, 0, 7, 10))
    expect(dayKey(plan.find((x) => x.key === 'w1d0')!.date)).toBe(dayKey(at(2027, 0, 8)))
  })
  it('marks done, missed, planned, game and pickup days', () => {
    const now = at(2027, 0, 13)
    const sessions = [done(2027, 0, 4, 'prog:hooper-athlete:w1d0'), done(2027, 0, 8, 'prog:hooper-athlete:w1d2')]
    const grid = monthGrid(2027, 0, { program: a, programDef: PROGRAMS.find((p) => p.id === a.id)!, sessions, workouts: [], activities: [{ id: 'p', kind: 'pickup', at: at(2027, 0, 9) }], now })
    const get = (d: number) => grid.days.find((x) => x.key === dayKey(at(2027, 0, d)))!
    expect(get(4).marks).toContain('done')
    expect(get(6).marks).toContain('missed')   // Wed week 1 not done
    expect(get(5).marks).toContain('game')
    expect(get(9).marks).toContain('pickup')
    expect(get(15).marks).toContain('planned')
    expect(grid.days.length % 7).toBe(0)
    expect(new Date(grid.days[0].date).getDay()).toBe(1) // weeks start Monday
  })
  it('exports upcoming sessions as an all-day calendar file', () => {
    const ics = toIcs([{ key: 'w1d0', week: 1, day: 0, date: at(2027, 0, 4, 0), title: 'Hooper Athlete: Week 1 · Lower power' }])
    expect(ics).toMatch(/^BEGIN:VCALENDAR/)
    expect(ics).toContain('DTSTART;VALUE=DATE:20270104')
    expect(ics).toContain('SUMMARY:Hooper Athlete: Week 1 · Lower power')
    expect(ics.trim().endsWith('END:VCALENDAR')).toBe(true)
  })
})
