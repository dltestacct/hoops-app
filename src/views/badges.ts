/** Badge pieces for Home, the Progress tab and the finish screen. */
import { state } from '../app'
import { badges, newBadges, type Badge } from '../badges'
import { doneSessions, planWeeks, programById, programProgress } from '../programs'
import { store } from '../store'
import { h, icon } from '../ui'

/** Everything the badge rules need, from the app's state. */
export function myBadges(): Badge[] {
  const s = state.settings
  const a = s.program
  const p = a && programById(a.id)
  let phasesDone = 0, programDone = false
  if (a && p) {
    const plan = planWeeks(p, a.weeks)
    const perWeek = Math.max(1, Math.min(a.liftDays.length || p.days.length, 7))
    const done = doneSessions(a, state.sessions)
    const weekDone = (w: number) => Array.from({ length: perWeek }, (_, d) => done.has(`w${w}d${d}`)).every(Boolean)
    for (const phase of [...new Set(plan.filter((w) => !w.test).map((w) => w.phase))]) {
      if (plan.filter((w) => w.phase === phase).every((w) => weekDone(w.week))) phasesDone++
    }
    programDone = programProgress(a, state.sessions).complete
  }
  const planned = a?.liftDays.length ? a.liftDays : [...new Set(state.workouts.flatMap((w) => w.days))]
  return badges({ sessions: state.sessions, workouts: state.workouts, metrics: s.metrics, plays: s.plays, reach: s.reach,
    program: a, liftDays: planned, phasesDone, programDone })
}

/** A round medal: tier colour and icon when earned, a grey ring filling up toward the next level when not. */
export function medal(b: Badge, size: 'sm' | 'lg' = 'sm', tier = b.tier) {
  const earned = tier > 0
  const cls = earned ? (b.tiers > 1 ? `tier-${tier}` : 'tier-one') : 'locked'
  return h('span', { class: `medal ${cls} ${size}`, style: earned ? '' : `--p:${b.progress}`, 'aria-hidden': 'true' }, icon(b.icon))
}

export function badgeLabel(b: Badge, tier = b.tier): string {
  return `${b.title}${b.tiers > 1 && tier ? ` · ${b.tierName && tier === b.tier ? b.tierName : ['Bronze', 'Silver', 'Gold', 'Platinum'][tier - 1]}` : ''}`
}

/** One badge as a row: medal, name and level, and what's next. */
export function badgeRow(b: Badge) {
  return h('li', { class: `badge-row ${b.tier ? 'earned' : ''}` }, medal(b),
    h('span', { class: 'grow' }, h('strong', {}, badgeLabel(b)), h('small', {}, b.tier === b.tiers ? b.about : b.toGo)))
}

/** The badges that are closest to the next level, rim and strength first when tied. */
export function nextUp(list: Badge[], n = 3): Badge[] {
  return list.filter((b) => b.tier < b.tiers && !/Add your standing reach/.test(b.toGo)).sort((a, b) => b.progress - a.progress).slice(0, n)
}

/** For the finish screen: badge levels earned since last time, remembered so they show once. */
export async function celebrateNew() {
  const fresh = newBadges(myBadges(), state.settings.badgesSeen ?? [])
  if (!fresh.length) return null
  state.settings = { ...state.settings, badgesSeen: [...(state.settings.badgesSeen ?? []), ...fresh.map((x) => x.key)] }
  await store.saveSettings(state.settings)
  const shown = fresh.slice(-3)
  return h('div', { class: 'card new-badges', role: 'status' },
    h('p', { class: 'label' }, fresh.length === 1 ? 'New badge' : `${fresh.length} new badges`),
    h('ul', { class: 'badge-list' }, ...shown.map((x) => h('li', { class: 'badge-row earned' }, medal(x.badge, 'lg', x.tier),
      h('span', { class: 'grow' }, h('strong', {}, badgeLabel(x.badge, x.tier)), h('small', {}, x.badge.about))))),
    fresh.length > shown.length && h('p', { class: 'meta' }, `And ${fresh.length - shown.length} more on the Progress tab.`))
}
