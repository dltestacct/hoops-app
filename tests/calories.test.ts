import { describe, expect, it } from 'vitest'
import { RECOVERY, sessionCalories } from '../src/calories'
import type { Session } from '../src/model'

const at = Date.UTC(2027, 0, 5, 18)
const s = (minutes: number, recovery: Session['recovery'] = []): Session =>
  ({ id: 's', workout: 'w', workoutName: 'W', startedAt: at, endedAt: at + minutes * 60e3, sets: [{ item: 'i', exercise: 'x', set: 1, weight: 100, amount: 5, unit: 'reps', at }], recovery })

describe('calories', () => {
  it('an hour of lifting at 190 lb is about 430 calories (5 METs)', () => {
    const c = sessionCalories(s(60), 190, 'lb')!
    expect(c.workout).toBe(431)
    expect(c.recovery).toBe(0)
  })
  it('recovery adds a little: sitting in heat or cold is about 1.3 METs', () => {
    const c = sessionCalories(s(60, [{ kind: 'sauna', minutes: 15, at }, { kind: 'cold', minutes: 3, at }]), 86, 'kg')!
    expect(c.recovery).toBe(Math.round(1.3 * 86 * (18 / 60)))
    expect(c.total).toBe(c.workout + c.recovery)
  })
  it('needs a body weight', () => {
    expect(sessionCalories(s(60), null, 'lb')).toBeNull()
  })
  it('has the four recovery kinds', () => {
    expect(Object.keys(RECOVERY)).toEqual(['sauna', 'steam', 'hot-tub', 'cold'])
  })
})
