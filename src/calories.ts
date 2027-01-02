/**
 * Rough calorie estimates from the Compendium of Physical Activities: METs x body weight (kg) x hours, where
 * 1 MET is about 1 kcal per kg per hour (sitting quietly). A gym session with weights is 5.0 METs (2024 compendium,
 * "gym/weight training combined"); sitting in a hot tub is 1.3 ("whirlpool, sitting"), used for sauna, steam and
 * cold plunge too. Estimates only: a heart-rate watch is far better. Pure functions.
 */
import type { RecoveryKind, Session } from './model'

export const RECOVERY: Record<RecoveryKind, { label: string; met: number }> = {
  sauna: { label: 'Sauna', met: 1.3 },
  steam: { label: 'Steam room', met: 1.3 },
  'hot-tub': { label: 'Hot tub', met: 1.3 },
  cold: { label: 'Cold plunge', met: 1.3 },
}
const WORKOUT_MET = 5

export function sessionCalories(s: Session, bodyweight: number | null, units: 'lb' | 'kg') {
  if (!bodyweight || s.endedAt == null) return null
  const kg = units === 'lb' ? bodyweight * 0.4536 : bodyweight
  // Cap at 3 hours so a workout left open overnight doesn't claim thousands.
  const hours = Math.min(3, (s.endedAt - s.startedAt) / 3600e3)
  const workout = Math.round(WORKOUT_MET * kg * hours)
  const recovery = Math.round((s.recovery ?? []).reduce((sum, r) => sum + RECOVERY[r.kind].met * kg * (r.minutes / 60), 0))
  return { workout, recovery, total: workout + recovery }
}
