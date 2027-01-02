/**
 * Cool-downs: after the work, easy stretches for the muscles the session hit hardest. Pure functions, no DOM.
 * Stretch picks follow common practice: hip flexors and quads after squats and jumps, hamstrings after hinges,
 * calves after jumps and calf work, chest and lats after presses and pulls.
 */
import { libraryExercise } from './catalog'

/** Muscle -> stretches from the library, best first. No special equipment beyond a wall. */
const STRETCHES: Record<string, string[]> = {
  Quads: ['half-kneeling-hip-flexor-rock', 'thomas-test-hip-extension'],
  'Hip Flexors': ['half-kneeling-hip-flexor-rock', 'spiderman-stretch'],
  Hamstrings: ['romanian-deadlift-hamstring-sweeps', 'leg-swings-front-to-back'],
  Glutes: ['90-90-hip-switches', 'seated-hip-rotation-range-test'],
  Adductors: ['adductor-groin-stretch', 'frog-rock-backs'],
  Calves: ['knee-to-wall-ankle-dorsiflexion-test', 'seated-ankle-circles'],
  Tibialis: ['seated-ankle-circles'],
  Chest: ['standing-wall-shoulder-opening-stretch', 'seated-thoracic-extension-chest-opener'],
  'Front Delts': ['standing-wall-shoulder-opening-stretch'],
  Triceps: ['supine-overhead-shoulder-flexion-test'],
  Lats: ['supine-overhead-shoulder-flexion-test', 'pilates-mermaid'],
  'Upper Back': ['open-book-rotation', 'quadruped-thoracic-rotation'],
  Traps: ['seated-lateral-neck-flexion-hold', 'seated-shoulder-rolls-scapular-retraction'],
  'Rear Delts': ['open-book-rotation'],
  'Lower Back': ['cat-camel', 'prone-press-up-spinal-extension'],
  Core: ['abdominals-stretch-variation-one', 'cat-camel'],
  Obliques: ['pilates-mermaid', 'open-book-rotation'],
  Forearms: ['seated-wrist-flexor-stretch', 'seated-wrist-extensor-stretch'],
  Biceps: ['standing-wall-shoulder-opening-stretch'],
}

/** Up to `count` stretches for the muscles worked most (share x sets), skipping any already in the session. */
export function cooldownFor(work: { exercise: string; sets: number }[], skip: string[] = [], count = 3, allowed: (id: string) => boolean = () => true): string[] {
  return pickFor(STRETCHES, work, skip, count, allowed)
}

/** Muscle -> moving warm-ups (dynamic, not long holds), best first. */
const WARMUPS: Record<string, string[]> = {
  Quads: ['worlds-greatest-stretch', 'walking-knee-hugs'],
  'Hip Flexors': ['worlds-greatest-stretch', 'leg-swings-front-to-back'],
  Glutes: ['walking-knee-hugs', 'hip-circles'],
  Hamstrings: ['leg-swings-front-to-back', 'hip-hinge-drill'],
  Adductors: ['spiderman-stretch', 'frog-rock-backs'],
  Calves: ['heel-and-toe-walks', 'seated-ankle-circles'],
  Tibialis: ['heel-and-toe-walks'],
  Chest: ['arm-circles-front-back', 'broomstick-pass-throughs'],
  'Front Delts': ['arm-circles-front-back', 'broomstick-pass-throughs'],
  Triceps: ['arm-circles-front-back'],
  Lats: ['quadruped-thoracic-rotation', 'scapular-pull-up'],
  'Upper Back': ['quadruped-thoracic-rotation', 'open-book-rotation'],
  'Rear Delts': ['arm-circles-front-back'],
  Traps: ['seated-shoulder-rolls-scapular-retraction'],
  'Lower Back': ['cat-camel', 'bird-dog'],
  Core: ['bird-dog', 'cat-camel'],
  Obliques: ['open-book-rotation'],
}

/** Up to `count` moving warm-ups for the muscles this workout works most, skipping any already in it. */
export function warmupFor(work: { exercise: string; sets: number }[], skip: string[] = [], count = 2, allowed: (id: string) => boolean = () => true): string[] {
  return pickFor(WARMUPS, work, skip, count, allowed)
}

function pickFor(map: Record<string, string[]>, work: { exercise: string; sets: number }[], skip: string[], count: number, allowed: (id: string) => boolean) {
  const load = new Map<string, number>()
  for (const { exercise, sets } of work) {
    for (const [m, share] of libraryExercise(exercise)?.muscles ?? []) load.set(m, (load.get(m) ?? 0) + share * Math.max(1, sets))
  }
  const picked: string[] = []
  for (const [muscle] of [...load].sort((a, b) => b[1] - a[1])) {
    if (picked.length >= count) break
    const id = (map[muscle] ?? []).find((s) => !picked.includes(s) && !skip.includes(s) && libraryExercise(s) && allowed(s))
    if (id) picked.push(id)
  }
  return picked
}
