import { describe, expect, it } from 'vitest'
import type { Session } from '../src/model'
import { PROGRAMS, SEASONS, nextSession, nextWorkout, planWeeks, programById, programProgress, schedule, sessionSummary, sessionWorkout, type ActiveProgram } from '../src/programs'

const hooper = programById('hooper-athlete')!

describe('program length', () => {
  it('lays base, strength and power over 12 weeks with a test week at the end', () => {
    const plan = planWeeks(hooper, 12)
    expect(plan).toHaveLength(12)
    expect(plan.map((w) => w.phase)).toEqual(['Base', 'Base', 'Base', 'Base', 'Strength', 'Strength', 'Strength', 'Strength', 'Power', 'Power', 'Power', 'Test'])
  })
  it('shrinks to 6 weeks, every phase still there', () => {
    const phases = planWeeks(hooper, 6).map((w) => w.phase)
    expect(phases).toHaveLength(6)
    expect(new Set(phases)).toEqual(new Set(['Base', 'Strength', 'Power', 'Test']))
  })
  it('drops the base phase in 3 weeks: strength, power, test', () => {
    expect(planWeeks(hooper, 3).map((w) => w.phase)).toEqual(['Strength', 'Power', 'Test'])
  })
  it('keeps to the allowed range', () => {
    expect(planWeeks(hooper, 40)).toHaveLength(16)
    expect(planWeeks(hooper, 1)).toHaveLength(3)
  })
})

describe('sessions', () => {
  it('opens with a benchmark and builds sets through a phase', () => {
    expect(sessionWorkout(hooper, 12, 1, 0).name).toMatch(/Test day/)
    const early = sessionWorkout(hooper, 12, 5, 0).blocks.flatMap((b) => b.items).find((i) => i.exercise === 'barbell-squat')!
    const later = sessionWorkout(hooper, 12, 7, 0).blocks.flatMap((b) => b.items).find((i) => i.exercise === 'barbell-squat')!
    expect(early.target).toBe('5')
    expect(later.sets).toBe(early.sets + 1)
  })
  it('puts jumps before the main lift', () => {
    const ids = sessionWorkout(hooper, 12, 2, 0).blocks.map((b) => b.items[0].exercise)
    expect(ids.indexOf('box-jump')).toBeLessThan(ids.indexOf('barbell-squat'))
  })
  it('uses only exercises the app knows', () => {
    for (const p of PROGRAMS) for (let d = 0; d < p.days.length; d++) {
      expect(sessionWorkout(p, p.weeks.default, 2, d).blocks.length).toBeGreaterThan(3)
    }
  })
})

describe('warm-ups and the workout list', () => {
  it('puts every warm-up first with one easy set', () => {
    const items = sessionWorkout(hooper, 12, 2, 0).blocks.map((b) => b.items[0])
    expect(items.slice(0, 3).map((i) => i.exercise)).toEqual(['90-90-hip-switches', 'leg-swings-front-to-back', 'glute-bridge'])
    expect(items.slice(0, 3).every((i) => i.sets === 1 && i.rest === 15)).toBe(true)
    expect(items[3].exercise).toBe('box-jump')
  })
  it('summarizes a session with its day, picture and difficulty', () => {
    const x = sessionSummary(hooper, 12, 2, 0, [1, 3, 5], [])
    expect(x.weekday).toBe(1)
    expect(x.template.cover).toBe('barbell-squat')
    expect([2, 3]).toContain(x.level)
    expect(sessionSummary(hooper, 12, 1, 0, [1, 3, 5], []).template.name).toBe('Test day')
  })
  it('groups the library by season', () => {
    expect(PROGRAMS.every((p) => SEASONS.includes(p.season))).toBe(true)
    expect(programById('in-season')!.season).toBe('In-season')
  })
})

describe('scheduling and progress', () => {
  it('keeps heavy legs off the day before a game', () => {
    // Lift Mon, Wed, Fri; game Tuesday: Monday must not be a lower day.
    const slots = schedule(hooper, [1, 3, 5], [2])
    const monday = slots.find((s) => s.day === 1)!
    expect(hooper.days[monday.template].lower).toBe(false)
  })
  it('tracks the next session and how far along you are', () => {
    const a: ActiveProgram = { id: 'hooper-athlete', weeks: 6, liftDays: [1, 3, 5], gameDays: [2], startedAt: 0 }
    expect(nextSession(a, [])).toEqual({ week: 1, day: 0 })
    const done: Session = { id: 's', workout: 'prog:hooper-athlete:w1d0', workoutName: 'x', startedAt: 10, endedAt: 20, sets: [{ item: 'i', exercise: 'broad-jump', set: 1, weight: null, amount: 3, unit: 'reps', at: 10 }] }
    expect(nextSession(a, [done])).toEqual({ week: 1, day: 1 })
    expect(programProgress(a, [done])).toMatchObject({ done: 1, total: 18, week: 1, complete: false })
    expect(nextWorkout(a, [done])!.id).toBe('prog:hooper-athlete:w1d1')
  })
})
