import { describe, expect, it } from 'vitest'
import data from '../src/data/equipment.json'
import { LIBRARY } from '../src/catalog'

const ids = new Set(LIBRARY.map((e) => e.id))
const needs = data.needs as Record<string, string[]>
const swaps = data.swaps as Record<string, string[]>

describe('equipment data', () => {
  it('lists the equipment of every exercise in the library, with known gear only', () => {
    expect(Object.keys(needs).sort()).toEqual([...ids].sort())
    for (const gear of Object.values(needs)) for (const g of gear) expect(data.gear, g).toHaveProperty(g)
  })

  it('swaps only to real exercises, never to itself, at most 8 each', () => {
    for (const [id, list] of Object.entries(swaps)) {
      expect(ids.has(id)).toBe(true)
      expect(list.length).toBeLessThanOrEqual(8)
      for (const s of list) {
        expect(ids.has(s), s).toBe(true)
        expect(s).not.toBe(id)
      }
    }
  })

  it('tags the exercises in the starting split as expected', () => {
    expect(needs['machine-horizontal-leg-press']).toEqual(['leg-press'])
    expect(needs['cable-rope-face-pulls']).toEqual(['cable'])
    expect(needs['barbell-squat']).toEqual(['barbell', 'rack'])
    expect(needs['pull-ups']).toEqual(['pull-up-bar'])
    expect(needs['copenhagen-plank']).toEqual(['bench'])
  })

  it('offers a swap without the missing machine', () => {
    expect(swaps['cable-rope-face-pulls']).toContain('band-high-face-pull')
    const legPress = swaps['machine-horizontal-leg-press'].map((s) => needs[s])
    expect(legPress.some((g) => !g.includes('leg-press'))).toBe(true)
  })
})
