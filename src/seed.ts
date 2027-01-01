import type { Block, CustomExercise, Item, Unit, Workout } from './model'

/** Exercises in the starting split that have no 3D demo. */
/**
 * Exercises the 3D library doesn't have, built into the app: written cues instead of a demo, with a group, a
 * difficulty and the equipment they need, so the builder and the swaps treat them like library exercises.
 * Added on every start if missing, so phones that were set up earlier get them too.
 */
export const EXTRA_EXERCISES: (CustomExercise & { group: string; level: 1 | 2 | 3; needs: string[] })[] = [
  {
    id: 'custom:ab-wheel-rollout',
    name: 'Ab Wheel Rollout',
    cues: 'Kneel with your hands on the wheel under your shoulders. Brace your abs and squeeze your glutes. Roll out slowly as far as you can keep your lower back flat, then pull back with your abs. Shorten the roll before your back sags.',
    group: 'core',
    level: 2,
    needs: ['ab-wheel'],
  },
]

export const SEED_CUSTOM: CustomExercise[] = [
  {
    id: 'custom:band-pull-apart',
    name: 'Band Pull-Apart',
    cues: 'Hold a band at shoulder height, arms straight. Pull it apart until it touches your chest, squeezing the shoulder blades. Control it back.',
  },
  {
    id: 'custom:hamstring-walkout',
    name: 'Hamstring Walkout',
    cues: 'From a glute bridge, walk your heels out in small steps until your legs are nearly straight, then walk them back. Keep the hips up.',
  },
  {
    id: 'custom:depth-drop-broad-jump',
    name: 'Depth Drop to Broad Jump',
    cues: 'Step off a low box, land on both feet and jump forward as far as you can right away. Stick the landing. Short ground contact.',
  },
]

let n = 0
const id = (p: string) => `${p}-seed-${++n}`

function item(exercise: string, sets: number, target: string, opts: { unit?: Unit; side?: boolean; rest?: number; note?: string } = {}): Item {
  return { id: id('i'), exercise, sets, target, unit: opts.unit ?? 'reps', perSide: opts.side ?? false, rest: opts.rest ?? 90, note: opts.note }
}

const block = (...items: Item[]): Block => ({ id: id('b'), items })

/** A sample A/B split for demos and tests (loaded with ?demo). New users start without it. */
export function seedWorkouts(now = Date.now()): Workout[] {
  return [
    {
      id: 'w-seed-a',
      name: 'Workout A: power, push, quad',
      days: [0],
      note: 'Jumps stay low-volume because of game and pickup days. Stop a set while it still feels fast.',
      updatedAt: now,
      blocks: [
        block(item('jump-rope', 1, '120', { unit: 'sec', rest: 15 })),
        block(item('dead-hang', 2, '30', { unit: 'sec', rest: 30 })),
        block(item('worlds-greatest-stretch', 1, '3', { side: true, rest: 15 })),
        block(item('banded-monster-walk', 2, '12', { side: true, rest: 20 })),
        block(item('custom:band-pull-apart', 1, '15', { rest: 15 })),
        block(item('glute-bridge', 1, '10', { rest: 30 })),
        block(item('broad-jump', 3, '3', { rest: 60, note: 'Full recovery between sets.' })),
        block(item('box-jump', 3, '3', { rest: 60, note: 'Step down, never jump down.' })),
        block(item('barbell-bench-press', 4, '5', { rest: 15 }), item('dead-bug', 3, '6', { side: true, rest: 90 })),
        block(item('barbell-squat', 4, '5', { rest: 15 }), item('dumbbell-stiff-leg-deadlift', 3, '8', { rest: 90, note: 'Demo is the closest match to a dumbbell RDL.' })),
        block(item('single-arm-landmine-press', 3, '8', { side: true, rest: 15 }), item('dumbbell-suitcase-carry', 3, '20', { unit: 'yd', side: true, rest: 75 })),
        block(item('pull-ups', 3, '5', { rest: 15 }), item('parallel-bar-dips', 3, '8', { rest: 75 })),
        block(item('hanging-knee-raises', 2, '10', { rest: 45, note: 'Then 2 min of stretching.' })),
      ],
    },
    {
      id: 'w-seed-b',
      name: 'Workout B: hinge, pull, posterior',
      days: [2],
      updatedAt: now,
      blocks: [
        block(item('jump-rope', 1, '120', { unit: 'sec', rest: 15 })),
        block(item('dead-hang', 2, '30', { unit: 'sec', rest: 30 })),
        block(item('custom:hamstring-walkout', 1, '5', { rest: 15 })),
        block(item('quadruped-thoracic-rotation', 1, '5', { side: true, rest: 15 })),
        block(item('banded-monster-walk', 2, '12', { side: true, rest: 20 })),
        block(item('glute-bridge', 1, '10', { rest: 30 })),
        block(item('custom:depth-drop-broad-jump', 3, '3', { rest: 60 })),
        block(item('machine-horizontal-leg-press', 4, '6-8', { rest: 15, note: 'Feet high, shoulder-width.' }), item('elbow-side-plank', 3, '35', { unit: 'sec', side: true, rest: 90 })),
        block(item('pull-ups', 4, '5', { rest: 15 }), item('cable-rope-face-pulls', 3, '15', { rest: 75 })),
        block(item('cable-seated-single-arm-row', 3, '10', { side: true, rest: 15 }), item('copenhagen-plank', 2, '20', { unit: 'sec', side: true, rest: 75 })),
        block(item('single-leg-dumbbell-romanian-deadlift', 2, '8', { side: true, rest: 60 })),
        block(item('rkc-plank', 2, '20', { unit: 'sec', rest: 45, note: 'Then 2 min of stretching.' })),
      ],
    },
  ]
}
