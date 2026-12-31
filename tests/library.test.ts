import { describe, expect, it } from 'vitest'
import { needsOf } from '../src/checkin'
import { LIBRARY } from '../src/catalog'
import { GROUPS, browse, groupCounts, groupOf, levelOf, pickFor, unavailableAt } from '../src/library'
import { DEFAULT_SETUPS, parseBackup } from '../src/model'

const [gym, home] = DEFAULT_SETUPS

describe('library groups and levels', () => {
  it('knows the built-in ab wheel rollout: core, at home, not at a place without a wheel', () => {
    const wheel = browse('core', home).find((c) => c.id === 'custom:ab-wheel-rollout')!
    expect(wheel).toMatchObject({ name: 'Ab Wheel Rollout', missing: [] })
    expect(browse('core', { id: 'x', name: 'Hotel', gear: [] }).find((c) => c.id === 'custom:ab-wheel-rollout')!.missing).toEqual(['ab-wheel'])
  })
  it('puts every exercise in one group with a level', () => {
    for (const e of LIBRARY) {
      expect(GROUPS[groupOf(e.id)!], e.id).toBeTruthy()
      expect([1, 2, 3], e.id).toContain(levelOf(e.id))
    }
    expect(Object.values(groupCounts()).reduce((a, b) => a + b, 0)).toBe(LIBRARY.length + 1)
  })
  it('rates lifts by load and skill, and jumps by impact', () => {
    expect(levelOf('bodyweight-squat')).toBe(1)
    expect(levelOf('dumbbell-goblet-squat')).toBe(2)
    expect(levelOf('barbell-squat')).toBe(3)
    expect(levelOf('pistol-squat')).toBe(3)
    expect(levelOf('pogo-hops')).toBe(1)
    expect(levelOf('single-leg-bound')).toBe(3)
    expect(levelOf('wall-sit')).toBe(1)
  })
  it('sorts by muscle group, not by name', () => {
    expect(groupOf('barbell-romanian-deadlift')).toBe('posterior')
    expect(groupOf('pull-ups')).toBe('back')
    expect(groupOf('box-jump')).toBe('jumps')
    expect(groupOf('cycling-sprint')).toBe('conditioning')
    expect(groupOf('cable-wood-chopper')).toBe('core')
  })
})

describe('browsing for a setup', () => {
  it('lists easy first and flags missing gear with a swap', () => {
    const legs = browse('legs', home)
    expect(legs[0].level).toBe(1)
    expect(legs.at(-1)!.level).toBe(3)
    const squat = legs.find((c) => c.id === 'barbell-squat')!
    expect(squat.missing).toContain('barbell')
    expect(squat.swap).toBeTruthy()
    // The swap can be done at home.
    expect(needsOf(squat.swap!).every((g) => home.gear.includes(g))).toBe(true)
    expect(pickFor(squat)).toBe(squat.swap)
  })
  it('has everything at the gym', () => {
    expect(browse('back', gym).every((c) => c.missing.length === 0)).toBe(true)
  })
  it('filters by level and to what the setup has', () => {
    expect(browse('chest', gym, { level: 3 }).every((c) => c.level === 3)).toBe(true)
    const homeOnly = browse('legs', home, { onlyAvailable: true })
    expect(homeOnly.length).toBeGreaterThan(5)
    expect(homeOnly.every((c) => c.missing.length === 0)).toBe(true)
    // No pull-up bar at home.
    expect(browse('core', home).find((c) => c.id === 'hanging-leg-raise')?.missing).toContain('pull-up-bar')
  })
  it('tells the check-in what a setup lacks', () => {
    expect(unavailableAt(home, ['band', 'cable', 'dumbbells'])).toEqual(['cable', 'dumbbells'])
  })
  it('gives older backups the default setups', () => {
    const old = JSON.stringify({ app: 'hoops', version: 1, workouts: [], sessions: [], customExercises: [], settings: { units: 'kg', body: 'male', defaultRest: 60 } })
    const b = parseBackup(old)
    expect(b.settings.units).toBe('kg')
    expect(b.settings.setups.map((s) => s.name)).toEqual(['Life Time', 'Home'])
  })
})
