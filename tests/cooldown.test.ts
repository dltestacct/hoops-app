import { describe, expect, it } from 'vitest'
import { cooldownFor } from '../src/cooldown'
import { PROGRAMS, sessionSummary, sessionWorkout } from '../src/programs'

describe('cool-downs', () => {
  it('a squat and jump day stretches hips, quads or calves', () => {
    const c = cooldownFor([{ exercise: 'box-jump', sets: 3 }, { exercise: 'barbell-squat', sets: 4 }, { exercise: 'single-leg-standing-calf-raise', sets: 3 }])
    expect(c.length).toBe(3)
    expect(c).toContain('half-kneeling-hip-flexor-rock')
  })
  it('a press and pull day stretches chest and lats', () => {
    const c = cooldownFor([{ exercise: 'barbell-bench-press', sets: 4 }, { exercise: 'pull-ups', sets: 4 }, { exercise: 'dumbbell-row-unilateral', sets: 3 }])
    expect(c.some((id) => ['standing-wall-shoulder-opening-stretch', 'seated-thoracic-extension-chest-opener'].includes(id))).toBe(true)
    expect(c.some((id) => ['supine-overhead-shoulder-flexion-test', 'pilates-mermaid', 'open-book-rotation'].includes(id))).toBe(true)
  })
  it('skips stretches already in the warm-up', () => {
    expect(cooldownFor([{ exercise: 'barbell-squat', sets: 4 }], ['half-kneeling-hip-flexor-rock'])).not.toContain('half-kneeling-hip-flexor-rock')
  })
  it('every program session ends with a short cool-down of easy holds', () => {
    for (const p of PROGRAMS) {
      const w = sessionWorkout(p, p.weeks.default, 2, 0)
      const items = w.blocks.flatMap((b) => b.items)
      const cool = items.filter((i) => /-c\d+$/.test(i.id))
      expect(cool.length).toBeGreaterThanOrEqual(2)
      expect(items.slice(-cool.length)).toEqual(cool)
      for (const i of cool) expect(i).toMatchObject({ sets: 1, unit: 'sec', target: '30' })
    }
  })
  it('cool-down does not lower the workout difficulty', () => {
    const p = PROGRAMS.find((x) => x.id === 'hooper-athlete')!
    expect(sessionSummary(p, 12, 2, 0, [1, 3, 5], []).level).toBeGreaterThanOrEqual(2)
  })
})
