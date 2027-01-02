/**
 * Body parts for the pain check-in: naming a tap on the 3D body, the drills added to the warmup for each part,
 * and which exercises load it. Pure data and functions, no DOM.
 */

export type Side = 'left' | 'right' | null
export type FootZone = 'toes' | 'ball' | 'arch' | 'heel' | 'outer' | 'top'

export interface Region {
  label: string
  /** Library muscles this part belongs to: an exercise working them hard loads it. */
  muscles: string[]
  /** Library mistake regions for joints: an exercise with such a mistake loads it. */
  joints: string[]
  /** Warmup drills from the library, gentlest first. */
  drills: string[]
  /** Jumps, hops and runs load it too. */
  impact?: boolean
  sided: boolean
}

export const REGIONS: Record<string, Region> = {
  neck: { label: 'Neck', muscles: ['Neck', 'Traps'], joints: ['neck'], drills: ['seated-chin-tuck-neck-retraction', 'seated-lateral-neck-flexion-hold'], sided: false },
  chest: { label: 'Chest', muscles: ['Chest'], joints: [], drills: ['standing-wall-shoulder-opening-stretch', 'seated-thoracic-extension-chest-opener'], sided: true },
  'upper-back': { label: 'Upper back', muscles: ['Upper Back', 'Traps', 'Rear Delts'], joints: [], drills: ['open-book-rotation', 'seated-shoulder-rolls-scapular-retraction'], sided: true },
  lats: { label: 'Side of the back', muscles: ['Lats'], joints: [], drills: ['pilates-mermaid', 'quadruped-thoracic-rotation'], sided: true },
  abs: { label: 'Abs', muscles: ['Core'], joints: [], drills: ['cat-camel', 'dead-bug'], sided: false },
  obliques: { label: 'Side of the waist', muscles: ['Obliques'], joints: [], drills: ['open-book-rotation', 'pilates-mermaid'], sided: true },
  'lower-back': { label: 'Lower back', muscles: ['Lower Back'], joints: ['back'], drills: ['cat-camel', 'seated-pelvic-tilt-anterior-posterior', 'bird-dog'], sided: false },
  'hip-flexor': { label: 'Front of the hip', muscles: ['Hip Flexors'], joints: ['hips'], drills: ['half-kneeling-hip-flexor-rock', 'spiderman-stretch'], sided: true },
  glutes: { label: 'Glute', muscles: ['Glutes'], joints: ['hips'], drills: ['90-90-hip-switches', 'glute-bridge'], sided: true },
  hip: { label: 'Outer hip', muscles: ['Abductors'], joints: ['hips'], drills: ['hip-circles', 'banded-clamshell'], sided: true },
  groin: { label: 'Groin', muscles: ['Adductors'], joints: [], drills: ['adductor-groin-stretch', 'frog-rock-backs'], sided: true },
  quads: { label: 'Quad', muscles: ['Quads'], joints: [], drills: ['half-kneeling-hip-flexor-rock', 'leg-swings-front-to-back'], sided: true },
  hamstrings: { label: 'Hamstring', muscles: ['Hamstrings'], joints: [], drills: ['leg-swings-front-to-back', 'romanian-deadlift-hamstring-sweeps'], sided: true },
  'outer-thigh': { label: 'Outer thigh', muscles: ['Abductors', 'Quads'], joints: [], drills: ['hip-circles', '90-90-hip-switches'], sided: true },
  knee: { label: 'Knee', muscles: [], joints: ['knees'], drills: ['knee-flexion-extension-range-of-motion', 'banded-ankle-dorsiflexion-mobilization', 'glute-bridge'], impact: true, sided: true },
  'back-of-knee': { label: 'Back of the knee', muscles: ['Hamstrings', 'Calves'], joints: ['knees'], drills: ['knee-flexion-extension-range-of-motion', 'leg-swings-front-to-back'], sided: true },
  shin: { label: 'Shin', muscles: ['Tibialis'], joints: [], drills: ['seated-ankle-circles', 'tibialis-raise'], impact: true, sided: true },
  calf: { label: 'Calf', muscles: ['Calves'], joints: [], drills: ['banded-ankle-dorsiflexion-mobilization', 'bent-knee-soleus-raise'], impact: true, sided: true },
  ankle: { label: 'Ankle', muscles: ['Calves', 'Tibialis'], joints: ['feet'], drills: ['seated-ankle-circles', 'banded-ankle-dorsiflexion-mobilization'], impact: true, sided: true },
  foot: { label: 'Foot', muscles: ['Calves'], joints: ['feet'], drills: ['seated-ankle-circles', 'banded-ankle-dorsiflexion-mobilization'], impact: true, sided: true },
  shoulder: { label: 'Shoulder', muscles: ['Front Delts', 'Side Delts', 'Rear Delts'], joints: ['shoulders'], drills: ['arm-circles-front-back', 'seated-shoulder-rolls-scapular-retraction'], sided: true },
  biceps: { label: 'Biceps', muscles: ['Biceps'], joints: [], drills: ['standing-wall-shoulder-opening-stretch', 'arm-circles-front-back'], sided: true },
  triceps: { label: 'Triceps', muscles: ['Triceps'], joints: [], drills: ['arm-circles-front-back', 'seated-shoulder-rolls-scapular-retraction'], sided: true },
  elbow: { label: 'Elbow', muscles: [], joints: ['elbows'], drills: ['seated-wrist-flexor-stretch', 'seated-wrist-extensor-stretch'], sided: true },
  forearm: { label: 'Forearm', muscles: ['Forearms'], joints: [], drills: ['seated-wrist-flexor-stretch', 'seated-wrist-extensor-stretch'], sided: true },
  wrist: { label: 'Wrist', muscles: ['Forearms'], joints: ['wrists'], drills: ['seated-wrist-extensor-stretch', 'seated-wrist-flexor-stretch'], sided: true },
}

export const FOOT_ZONES: Record<FootZone, { label: string; phrase: string; drills: string[] }> = {
  toes: { label: 'Toes', phrase: 'toes', drills: ['seated-ankle-circles', 'heel-and-toe-walks'] },
  ball: { phrase: 'ball of the foot', label: 'Ball of foot', drills: ['seated-ankle-circles', 'single-leg-balance'] },
  arch: { phrase: 'arch', label: 'Arch', drills: ['seated-ankle-circles', 'banded-ankle-dorsiflexion-mobilization', 'single-leg-balance'] },
  heel: { phrase: 'heel', label: 'Heel', drills: ['banded-ankle-dorsiflexion-mobilization', 'seated-ankle-circles', 'bent-knee-soleus-raise'] },
  outer: { phrase: 'outer edge of the foot', label: 'Outer edge', drills: ['seated-ankle-circles', 'single-leg-balance'] },
  top: { phrase: 'top of the foot', label: 'Top of foot', drills: ['seated-ankle-circles', 'tibialis-raise'] },
}

export interface Spot {
  region: string
  side: Side
  zone?: FootZone
  severity: 'stiff' | 'sore' | 'painful'
}

export function spotLabel(s: Pick<Spot, 'region' | 'side' | 'zone'>): string {
  const base = s.zone ? FOOT_ZONES[s.zone].phrase : REGIONS[s.region]?.label.toLowerCase() ?? s.region
  const name = s.side ? `${s.side} ${base}` : base
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** Same body part, side and foot zone. */
export function sameSpot(a: Pick<Spot, 'region' | 'side' | 'zone'>, b: Pick<Spot, 'region' | 'side' | 'zone'>) {
  return a.region === b.region && a.side === b.side && (a.zone ?? null) === (b.zone ?? null)
}

/**
 * Names a tap on the 3D body. `joint` is the rig joint under the finger ("shinL" is the body's right shin: the rig's
 * L side is the negative-x side, the body's right hand). `along` is 1 nearest the torso. `normal` is the skin's
 * direction at rest, with the body looking towards +z.
 */
export function classifyTap(joint: string, along: number, normal: number[]): { region: string; side: Side } {
  const side: Side = joint.endsWith('L') ? 'right' : joint.endsWith('R') ? 'left' : null
  const bone = joint.replace(/[LR]$/, '').replace(/\d$/, '')
  const [nx, , nz] = normal
  // The way the skin mostly faces: front or back only when that beats the sideways part, and the reverse.
  const facing = Math.abs(nz) >= Math.abs(nx)
  const front = facing && nz > 0.35, back = facing && nz < -0.35
  // Inner: skin facing the middle of the body. The body's right side is at negative x.
  const inward = !facing && (side === 'right' ? nx > 0.5 : side === 'left' ? nx < -0.5 : false)
  const outward = !facing && (side === 'right' ? nx < -0.5 : side === 'left' ? nx > 0.5 : false)
  const sideOf = nx < 0 ? 'right' : 'left'
  switch (bone) {
    case 'head':
      return { region: 'neck', side: null }
    case 'chest':
      if (along > 0.78 && Math.abs(nx) > 0.55) return { region: 'shoulder', side: sideOf }
      if (along > 0.5) return { region: front ? 'chest' : back ? 'upper-back' : 'lats', side: front || back ? (Math.abs(nx) > 0.2 ? sideOf : null) : sideOf }
      return { region: front ? 'abs' : back ? 'lower-back' : 'obliques', side: front || back ? null : sideOf }
    case 'pelvis':
      if (back) return { region: 'glutes', side: sideOf }
      if (front) return { region: 'hip-flexor', side: sideOf }
      return { region: 'hip', side: sideOf }
    case 'thigh':
      if (along < 0.2) return { region: back ? 'back-of-knee' : 'knee', side }
      if (inward) return { region: 'groin', side }
      if (outward) return { region: 'outer-thigh', side }
      return { region: back ? 'hamstrings' : 'quads', side }
    case 'shin':
      if (along > 0.86) return { region: back ? 'back-of-knee' : 'knee', side }
      if (along < 0.1) return { region: 'ankle', side }
      return { region: nz < 0 ? 'calf' : 'shin', side }
    case 'foot':
      return { region: 'foot', side }
    case 'upper':
      if (along > 0.78) return { region: 'shoulder', side }
      return { region: front ? 'biceps' : back ? 'triceps' : along > 0.55 ? 'shoulder' : 'biceps', side }
    case 'fore':
      if (joint.startsWith('fore0') && along > 0.7) return { region: 'elbow', side }
      if (joint.startsWith('fore2') && along < 0.25) return { region: 'wrist', side }
      return { region: 'forearm', side }
    case 'grip':
      return { region: 'wrist', side }
    default:
      return { region: 'abs', side: null }
  }
}

/** Drills to add for a sore spot, gentlest first. */
export function drillsFor(spot: Pick<Spot, 'region' | 'zone'>): string[] {
  if (spot.region === 'foot' && spot.zone) return FOOT_ZONES[spot.zone].drills
  return REGIONS[spot.region]?.drills ?? []
}

const IMPACT = /jump|hop|bound|skip|sprint|\brun\b|running|plyo|depth|burpee|skater|landing|jumping jack/i

/** Whether an exercise loads a body part: works its muscles hard, has a form mistake there, or is impact work. */
export function loads(
  spot: Pick<Spot, 'region'>,
  exercise: { name: string; muscles: [string, number][]; mistakes: [string, string, string][] },
): boolean {
  const r = REGIONS[spot.region]
  if (!r) return false
  if (exercise.muscles.some(([m, share]) => share >= 0.5 && r.muscles.includes(m))) return true
  if (exercise.mistakes.some(([, region]) => r.joints.includes(region))) return true
  return Boolean(r.impact && IMPACT.test(exercise.name))
}

const OFF_FEET = /bridge|thrust|lying|laying|seated|supine|prone|kneeling|hanging|bench press|floor press|pullover|crunch|dead bug|bird dog/i
const LEG_MUSCLES = ['Quads', 'Glutes', 'Hamstrings', 'Calves']

/**
 * How much an exercise stresses a body part, 0 (none) to 1 (a lot): how hard it works the muscles there, form
 * mistakes at that joint, impact (jumps, sprints), and for legs and feet, whether you're standing on them.
 */
export function stressOn(
  spot: Pick<Spot, 'region'>,
  exercise: { name: string; muscles: [string, number][]; mistakes: [string, string, string][] },
): number {
  const r = REGIONS[spot.region]
  if (!r) return 0
  const share = (names: string[]) => Math.max(0, ...exercise.muscles.filter(([m]) => names.includes(m)).map(([, w]) => w))
  let score = 0.6 * share(r.muscles)
  if (exercise.mistakes.some(([, region]) => r.joints.includes(region))) score += 0.25
  if (r.impact) {
    if (IMPACT.test(exercise.name)) score += 0.45
    if (!OFF_FEET.test(exercise.name)) score += 0.15
    score += 0.1 * share(LEG_MUSCLES)
  }
  return Math.min(1, score)
}

export type StressLevel = 'Very low' | 'Low' | 'Moderate' | 'High'
export const stressLevel = (score: number): StressLevel => (score < 0.15 ? 'Very low' : score < 0.3 ? 'Low' : score < 0.5 ? 'Moderate' : 'High')
