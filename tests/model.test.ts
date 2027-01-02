import { describe, expect, it } from 'vitest'
import {
  blockLabels, moveTo, stepTarget,
  buildSteps, formatTarget, joinWithAbove, lastSets, move, parseBackup, progressByExercise,
  splitItem, targetNumber, workoutsForDay, formatClock,
  type Block, type Item, type Session, type Workout,
} from '../src/model'
import { LIBRARY, exerciseInfo, searchLibrary } from '../src/catalog'
import { SEED_CUSTOM, seedWorkouts } from '../src/seed'

const item = (id: string, sets: number, rest = 60): Item => ({ id, exercise: id, sets, target: '5', unit: 'reps', perSide: false, rest })
const workout = (blocks: Block[]): Workout => ({ id: 'w', name: 'W', days: [], blocks, updatedAt: 0 })

describe('buildSteps', () => {
  it('runs a single exercise set by set with rest between, none after the last', () => {
    const steps = buildSteps(workout([{ id: 'b', items: [item('squat', 3, 90)] }]))
    expect(steps.map((s) => s.label)).toEqual(['1', '2', '3'])
    expect(steps.map((s) => s.rest)).toEqual([90, 90, 0])
  })

  it('alternates a superset round by round and rests after each round', () => {
    const steps = buildSteps(workout([{ id: 'b', items: [item('bench', 2, 15), item('bug', 2, 90)] }]))
    expect(steps.map((s) => `${s.item.id}${s.set}`)).toEqual(['bench1', 'bug1', 'bench2', 'bug2'])
    expect(steps.map((s) => s.label)).toEqual(['A1', 'B1', 'A2', 'B2'])
    expect(steps.map((s) => s.rest)).toEqual([0, 90, 0, 0])
  })

  it('drops an item with fewer sets out of the later rounds', () => {
    const steps = buildSteps(workout([{ id: 'b', items: [item('squat', 4, 15), item('rdl', 3, 90)] }, { id: 'c', items: [item('jump', 1)] }]))
    expect(steps.map((s) => s.label).slice(0, 7)).toEqual(['A1', 'B1', 'A2', 'B2', 'A3', 'B3', 'A4'])
    // The 4th round has only the squat, so its own rest applies before the next block.
    expect(steps[6].rest).toBe(15)
    expect(steps.at(-1)!.rest).toBe(0)
  })

  it('skips items with zero sets and empty workouts', () => {
    expect(buildSteps(workout([]))).toEqual([])
    expect(buildSteps(workout([{ id: 'b', items: [item('x', 0)] }]))).toEqual([])
  })
})

describe('formatting', () => {
  it('describes targets', () => {
    expect(formatTarget({ sets: 3, target: '5', unit: 'reps', perSide: false })).toBe('3 x 5')
    expect(formatTarget({ sets: 2, target: '20', unit: 'sec', perSide: true })).toBe('2 x 20s per side')
    expect(formatTarget({ sets: 3, target: '20', unit: 'yd', perSide: true })).toBe('3 x 20 yd per side')
  })
  it('reads the first number of a target', () => {
    expect(targetNumber('6-8')).toBe(6)
    expect(targetNumber('max')).toBeNull()
  })
  it('formats a countdown', () => {
    expect(formatClock(90)).toBe('1:30')
    expect(formatClock(4.2)).toBe('0:05')
    expect(formatClock(-3)).toBe('0:00')
  })
})

const log = (exercise: string, set: number, weight: number | null, at = 0) => ({ item: exercise, exercise, set, weight, amount: 5, unit: 'reps' as const, at })
const session = (id: string, startedAt: number, sets: ReturnType<typeof log>[]): Session => ({ id, workout: 'w', workoutName: 'W', startedAt, endedAt: startedAt + 1, sets })

describe('history', () => {
  const sessions = [
    session('s1', 1000, [log('squat', 1, 185), log('squat', 2, 195)]),
    session('s2', 2000, [log('bench', 1, 135)]),
    session('s3', 3000, [log('squat', 2, 215), log('squat', 1, 205)]),
  ]

  it('finds the last time an exercise was done, sets in order', () => {
    expect(lastSets(sessions, 'squat').map((s) => s.weight)).toEqual([205, 215])
    expect(lastSets(sessions, 'squat', 3000).map((s) => s.weight)).toEqual([185, 195])
    expect(lastSets(sessions, 'deadlift')).toEqual([])
  })

  it('tracks the heaviest set per session, most recent exercise first', () => {
    const progress = progressByExercise(sessions)
    expect(progress.map((p) => p.exercise)).toEqual(['squat', 'bench'])
    expect(progress[0].points.map((p) => p.weight)).toEqual([195, 215])
    expect(progress[0].best).toBe(215)
  })

  it('ignores sets without a weight', () => {
    expect(progressByExercise([session('s', 1, [log('plank', 1, null)])])).toEqual([])
  })
})

describe('editing blocks', () => {
  const blocks: Block[] = [{ id: 'a', items: [item('a', 3)] }, { id: 'b', items: [item('b', 3)] }, { id: 'c', items: [item('c', 3)] }]

  it('moves and joins without changing the original', () => {
    expect(move(blocks, 0, 1).map((b) => b.id)).toEqual(['b', 'a', 'c'])
    expect(move(blocks, 0, -1)).toBe(blocks)
    const joined = joinWithAbove(blocks, 1)
    expect(joined.map((b) => b.items.map((i) => i.id))).toEqual([['a', 'b'], ['c']])
    expect(blocks[0].items).toHaveLength(1)
  })

  it('splits an item out of a superset', () => {
    const split = splitItem(joinWithAbove(blocks, 1), 0, 1)
    expect(split.map((b) => b.items.map((i) => i.id))).toEqual([['a'], ['b'], ['c']])
  })
})

describe('backup', () => {
  it('accepts its own format and fills missing settings', () => {
    const b = parseBackup(JSON.stringify({ app: 'hoops', version: 1, workouts: [], sessions: [], customExercises: [] }))
    expect(b.settings.units).toBe('lb')
  })
  it('refuses other files with a clear message', () => {
    expect(() => parseBackup('not json')).toThrow(/not valid JSON/)
    expect(() => parseBackup('{"app":"other"}')).toThrow(/not a backup from this app/)
    expect(() => parseBackup('{"app":"hoops","version":1,"workouts":[]}')).toThrow(/sessions/)
  })
})

describe('catalog and starting split', () => {
  it('has the whole library', () => {
    expect(LIBRARY).toHaveLength(680)
  })
  it('searches by words in any order and by main muscle', () => {
    expect(searchLibrary('jump box')[0].id).toBe('box-jump')
    expect(searchLibrary('', 'Calves').every((e) => e.muscles[0][0] === 'Calves')).toBe(true)
  })
  it('only uses exercises that exist', () => {
    for (const w of seedWorkouts()) {
      for (const b of w.blocks) for (const i of b.items) {
        expect(exerciseInfo(i.exercise, SEED_CUSTOM).name, i.exercise).not.toBe('Unknown exercise')
      }
    }
  })
  it('plans A on Sunday and B on Tuesday', () => {
    expect(workoutsForDay(seedWorkouts(), 0).map((w) => w.id)).toEqual(['w-seed-a'])
    expect(workoutsForDay(seedWorkouts(), 2).map((w) => w.id)).toEqual(['w-seed-b'])
  })
})

describe('editor helpers', () => {
  const blk = (...ids: string[]) => ({ id: ids.join(''), items: ids.map((id) => ({ id, exercise: id, sets: 3, target: '8', unit: 'reps' as const, perSide: false, rest: 60 })) })
  it('numbers blocks 1, 2, 3A, 3B', () => {
    expect(blockLabels([blk('a'), blk('b'), blk('c', 'd')])).toEqual([['1'], ['2'], ['3A', '3B']])
  })
  it('moves a block to any position', () => {
    const order = (bs: { id: string }[]) => bs.map((b) => b.id)
    const blocks = [blk('a'), blk('b'), blk('c'), blk('d')]
    expect(order(moveTo(blocks, 0, 3))).toEqual(['b', 'c', 'd', 'a'])
    expect(order(moveTo(blocks, 3, 1))).toEqual(['a', 'd', 'b', 'c'])
    expect(moveTo(blocks, 1, 9)).toBe(blocks)
  })
  it('steps a target, ranges too, never below 1', () => {
    expect(stepTarget('8', 1)).toBe('9')
    expect(stepTarget('6-8', -1)).toBe('5-7')
    expect(stepTarget('1', -1)).toBe('1')
    expect(stepTarget('30', 5)).toBe('35')
    expect(stepTarget('max', 1)).toBe('max')
  })
})
