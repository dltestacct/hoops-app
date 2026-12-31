import { describe, expect, it } from 'vitest'
import { prescribe, recommendedOrder, roleOf, rxLabel } from '../src/prescribe'

describe('what part an exercise plays', () => {
  it('tells main lifts from accessories and isolation', () => {
    expect(roleOf('barbell-squat')).toBe('main')
    expect(roleOf('barbell-bench-press')).toBe('main')
    expect(roleOf('pull-ups')).toBe('main')
    expect(roleOf('dumbbell-goblet-squat')).toBe('accessory')
    expect(roleOf('machine-leg-extension')).toBe('isolation')
    expect(roleOf('dumbbell-curl')).toBe('isolation')
    expect(roleOf('box-jump')).toBe('power')
    expect(roleOf('90-90-hip-switches')).toBe('warmup')
    expect(roleOf('dead-bug')).toBe('core')
  })
})

describe('sets and reps by goal', () => {
  it('goes heavy and low-rep with long rests for strength', () => {
    expect(prescribe('barbell-squat', 'strength')).toMatchObject({ sets: 4, target: '5', unit: 'reps', rest: 180 })
  })
  it('goes moderate reps and shorter rests for muscle', () => {
    expect(prescribe('barbell-squat', 'muscle')).toMatchObject({ sets: 4, target: '6-10', rest: 120 })
    expect(prescribe('dumbbell-curl', 'muscle')).toMatchObject({ sets: 3, target: '10-15', rest: 60 })
  })
  it('keeps jumps low-rep and rested', () => {
    expect(prescribe('box-jump', 'power')).toMatchObject({ sets: 4, target: '3', rest: 120 })
  })
  it('uses seconds for holds, yards for carries, per side for one-sided work', () => {
    expect(prescribe('wall-sit', 'muscle')).toMatchObject({ unit: 'sec' })
    expect(prescribe('dumbbell-suitcase-carry', 'strength')).toMatchObject({ unit: 'yd', perSide: true })
    expect(prescribe('bulgarian-split-squat', 'muscle').perSide).toBe(true)
    expect(prescribe('barbell-squat', 'muscle').perSide).toBe(false)
  })
  it('gives your own exercises a plain default', () => {
    expect(prescribe('custom:slides-ab12', 'strength', 75)).toMatchObject({ sets: 3, target: '8', rest: 75 })
  })
  it('reads well', () => {
    expect(rxLabel(prescribe('barbell-squat', 'strength'))).toBe('4 x 5 · 3 min rest')
  })
})

describe('session order', () => {
  it('runs warmup, jumps, main lifts, accessories, core', () => {
    const order = recommendedOrder(['dead-bug', 'dumbbell-curl', 'barbell-squat', 'box-jump', '90-90-hip-switches', 'dumbbell-goblet-squat'])
    expect(order).toEqual(['90-90-hip-switches', 'box-jump', 'barbell-squat', 'dumbbell-goblet-squat', 'dumbbell-curl', 'dead-bug'])
  })
})
