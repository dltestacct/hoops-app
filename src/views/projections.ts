/**
 * Projections: where each benchmark is heading by the end of your program, with a chart of what you've logged
 * and the line ahead, and a date for each milestone.
 */
import { info, state } from '../app'
import { keyLifts } from '../dashboard'
import { isLower } from '../progress'
import { BENCHES, formatBench, type BenchId } from '../benchmarks'
import { programById } from '../programs'
import { etaFor, horizonFor, milestoneForecasts, projectAll, projectLift, type MilestoneForecast, type Point, type Projection } from '../projections'
import { fill, h, header, icon } from '../ui'
import { badgeLabel, medal, myBadges } from './badges'

const SVG = 'http://www.w3.org/2000/svg'
const DAY = 864e5
const short = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

function svg(tag: string, attrs: Record<string, string | number>, text?: string) {
  const el = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
  if (text != null) el.textContent = text
  return el
}

const fmt = (p: Projection, v: number) =>
  p.id === 'workouts' ? `${Math.round(v)} workouts` : p.id === 'lift' ? `${Math.round(v)} ${state.settings.units}` : formatBench(p.id as BenchId, v, state.settings.units)

/**
 * History as a solid line with dots, the projection dashed (or a shaded band when rough), a dotted target and a
 * Today marker. Tap or hover anywhere for the nearest value. One axis.
 */
function chart(p: Projection, horizon: number, now: number, target?: number) {
  const W = 340, H = 180, L = 40, R = 12, T = 14, B = 26
  const ahead: Point[] = []
  if (p.at) for (let t = now; t <= horizon + 1; t += 7 * DAY) ahead.push({ at: t, value: p.at(t) })
  if (p.at && ahead.at(-1)!.at < horizon) ahead.push({ at: horizon, value: p.at(horizon) })
  const start = Math.min(p.history[0]?.at ?? now - 28 * DAY, now - 14 * DAY)
  const values = [...p.history.map((x) => x.value), ...ahead.map((x) => x.value), ...(p.range ?? []), ...(target != null ? [target] : [])]
  let lo = Math.min(...values), hi = Math.max(...values)
  const pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.05 || 1
  lo -= pad; hi += pad
  const x = (t: number) => L + ((t - start) / (horizon - start)) * (W - L - R)
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'proj-chart', role: 'img', 'aria-label': `${p.label}: chart of logged results and the projection` })

  // Recessive grid: three lines with their values.
  for (const f of [0, 0.5, 1]) {
    const v = lo + pad + f * (hi - lo - 2 * pad)
    root.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 6, y: y(v) + 4, class: 'axis', 'text-anchor': 'end' }, fmt(p, v).replace(/ .*/, '')))
  }
  root.append(svg('line', { x1: x(now), x2: x(now), y1: T - 4, y2: H - B, class: 'today' }), svg('text', { x: x(now), y: H - 8, class: 'axis', 'text-anchor': 'middle' }, 'Today'))
  root.append(svg('text', { x: L, y: H - 8, class: 'axis' }, short(start)), svg('text', { x: W - R, y: H - 8, class: 'axis', 'text-anchor': 'end' }, short(horizon)))

  if (target != null) {
    root.append(svg('line', { x1: L, x2: W - R, y1: y(target), y2: y(target), class: 'target' }),
      svg('text', { x: L + 4, y: y(target) - 5, class: 'axis target-label' }, `Target ${fmt(p, target)}`))
  }
  const last = p.history.at(-1)
  if (p.range && last) {
    root.append(svg('path', { d: `M${x(Math.max(now, last.at))},${y(p.range[0])} L${x(horizon)},${y(p.range[0])} L${x(horizon)},${y(p.range[1])} L${x(Math.max(now, last.at))},${y(last.value)} Z`, class: 'band' }),
      svg('text', { x: x(horizon) - 4, y: y(p.range[1]) - 5, class: 'axis', 'text-anchor': 'end' }, 'Rough range'))
  }
  if (ahead.length > 1) root.append(svg('polyline', { points: ahead.map((q) => `${x(q.at)},${y(q.value)}`).join(' '), class: 'ahead' }))
  if (p.history.length > 1) root.append(svg('polyline', { points: p.history.map((q) => `${x(q.at)},${y(q.value)}`).join(' '), class: 'line' }))
  // Dots only where they stay readable; a long history keeps the line.
  if (p.history.length <= 24) for (const q of p.history) root.append(svg('circle', { cx: x(q.at), cy: y(q.value), r: 4, class: 'dot' }))

  // The hover and tap layer: nearest logged or projected point.
  const all = [...p.history.map((q) => ({ ...q, kind: 'logged' })), ...ahead.slice(1).map((q) => ({ ...q, kind: 'projected' }))]
  const cursor = svg('line', { x1: 0, x2: 0, y1: T - 4, y2: H - B, class: 'cursor', visibility: 'hidden' })
  const mark = svg('circle', { r: 5, class: 'mark', visibility: 'hidden' })
  root.append(cursor, mark)
  const tip = h('p', { class: 'proj-tip', 'aria-live': 'polite' }, 'Tap the chart for a value.')
  const show = (e: PointerEvent) => {
    if (!all.length) return
    const box = root.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    const q = all.reduce((a, b) => (Math.abs(x(b.at) - px) < Math.abs(x(a.at) - px) ? b : a))
    for (const el of [cursor, mark]) el.setAttribute('visibility', 'visible')
    cursor.setAttribute('x1', String(x(q.at))); cursor.setAttribute('x2', String(x(q.at)))
    mark.setAttribute('cx', String(x(q.at))); mark.setAttribute('cy', String(y(q.value)))
    tip.textContent = `${short(q.at)}: ${fmt(p, q.value)}${q.kind === 'projected' ? ' (projected)' : ''}`
  }
  root.addEventListener('pointermove', show)
  root.addEventListener('pointerdown', show)
  return h('div', { class: 'proj-figure' }, root, tip)
}

/** The numbers behind a chart, for reading or a screen reader. */
function table(p: Projection, horizon: number, now: number) {
  const rows: [string, string][] = p.history.map((q) => [short(q.at), fmt(p, q.value)])
  if (p.at) rows.push([`${short(horizon)} (projected)`, fmt(p, p.at(horizon))])
  if (p.range) rows.push([`${short(horizon)} (rough range)`, `${fmt(p, p.range[0])} to ${fmt(p, p.range[1])}`])
  void now
  return h('details', { class: 'proj-table' }, h('summary', {}, 'See the numbers'),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, p.label))),
      h('tbody', {}, ...rows.slice(-14).map(([d, v]) => h('tr', {}, h('td', {}, d), h('td', {}, v))))))
}

function headline(p: Projection) {
  const now = p.history.length ? (p.id === 'bodyweight' || p.id === 'workouts' ? p.history.at(-1)!.value : Math.max(...p.history.map((q) => q.value))) : null
  const then = p.range ? `${fmt(p, p.range[0]).replace(/ .*/, '')} to ${fmt(p, p.range[1])}` : p.atEnd != null ? fmt(p, p.atEnd) : '—'
  return h('p', { class: 'proj-head' },
    h('span', { class: 'proj-now' }, now == null ? 'No results yet' : fmt(p, now)),
    p.method !== 'none' && h('span', { class: 'proj-arrow', 'aria-hidden': 'true' }, '→'),
    p.method !== 'none' && h('span', { class: 'proj-then' }, then),
    p.method === 'rough' && h('span', { class: 'lvl rough-tag' }, 'Rough'))
}

function milestoneLine(m: MilestoneForecast) {
  return h('li', { class: `milestone ${m.status === 'done' ? 'earned' : ''}` },
    h('span', { class: 'ms-badge', 'aria-hidden': 'true' }, m.status === 'done' ? icon('check') : String(Math.round(m.progress * 100))),
    h('span', { class: 'grow' }, h('strong', {}, m.title), h('small', { class: m.status === 'date' ? 'eta' : '' }, m.forecast)))
}

export function renderProjections(root: HTMLElement) {
  const s = state.settings
  const now = Date.now()
  const horizon = horizonFor(s.program, now)
  const program = s.program && programById(s.program.id)
  const endName = program && horizon === s.program!.startedAt + s.program!.weeks * 7 * DAY ? `the end of ${program.name} (${short(horizon)})` : `12 weeks from now (${short(horizon)})`
  const input = { sessions: state.sessions, metrics: s.metrics, plays: s.plays, inSeason: s.plays && s.inSeason, horizon, now }
  const projections = projectAll(input)
  const forecasts = milestoneForecasts({ ...input, reach: s.reach })
  const upcoming = forecasts.filter((m) => m.status !== 'done').sort((a, b) => (a.eta ?? Infinity) - (b.eta ?? Infinity))
  const allBadges = myBadges()
  const lifts = keyLifts(state.sessions, 4).map((id) => projectLift(state.sessions, id, info(id).name, s.plays && s.inSeason && isLower(id), horizon, now))

  fill(root,
    header('Progress'),
    h('p', { class: 'meta pad' }, `Where you're heading by ${endName}, from what you've logged. It updates every time you log a set, a weigh-in or a jump.`),
    h('section', { class: 'card proj-summary' },
      h('h2', { class: 'card-title' }, `By ${short(horizon)}`),
      h('ul', { class: 'proj-summary-list' }, ...projections.map((p) => h('li', {}, h('span', {}, p.label), headline(p))))),
    h('h2', { class: 'section' }, 'Benchmarks'),
    h('div', { class: 'proj-grid' }, ...projections.map((p) => {
      const goal = p.id !== 'workouts' && p.id !== 'lift' ? s.goals.find((g) => g.kind === p.id) : undefined
      const better = p.id === 'workouts' || p.id === 'lift' || BENCHES[p.id as BenchId].higherIsBetter
      const eta = goal && etaFor(p, goal.value, better, now)
      return h('section', { class: 'card proj-card' },
        h('h3', { class: 'card-title' }, p.label),
        headline(p),
        p.method === 'none'
          ? h('p', { class: 'meta' }, p.need ?? '')
          : [
            chart(p, horizon, now, goal?.value),
            h('p', { class: 'meta' }, p.basis),
            goal && h('p', { class: 'meta eta' }, eta ? `Target ${fmt(p, goal.value)}: around ${short(eta)}` : `Target ${fmt(p, goal.value)}: not within a year at this pace`),
            table(p, horizon, now),
          ])
    })),
    h('h2', { class: 'section' }, 'Your lifts'),
    lifts.length === 0 && h('p', { class: 'meta pad' }, 'Log sets with weight and your main lifts show up here, each with its trend.'),
    h('div', { class: 'proj-grid' }, ...lifts.map((p) => {
      const goal = s.goals.find((g) => g.kind === 'lift' && info(g.exercise ?? '').name === p.label)
      const eta = goal && etaFor(p, goal.value, true, now)
      return h('section', { class: 'card proj-card' },
        h('h3', { class: 'card-title' }, p.label),
        headline(p),
        p.method === 'none' && p.history.length < 2 ? h('p', { class: 'meta' }, p.need ?? '') : [
          chart(p, horizon, now, goal?.value),
          h('p', { class: 'meta' }, p.method === 'none' ? p.need : p.basis),
          goal && h('p', { class: 'meta eta' }, eta ? `Target ${fmt(p, goal.value)}: around ${short(eta)}` : `Target ${fmt(p, goal.value)}: not within a year at this pace`),
          table(p, horizon, now),
        ])
    })),
    h('h2', { class: 'section', id: 'badges' }, 'Badges'),
    h('section', { class: 'card' },
      h('h3', { class: 'card-title' }, `${allBadges.reduce((n, b) => n + b.tier, 0)} earned`),
      h('p', { class: 'meta' }, 'Weekly consistency counts, never daily streaks, so rest days never cost you a badge.'),
      h('ul', { class: 'badge-shelf' }, ...allBadges.map((b) => h('li', { class: `shelf-item ${b.tier ? 'earned' : ''}` },
        medal(b, 'lg'),
        h('strong', {}, badgeLabel(b)),
        h('small', {}, b.tier === b.tiers ? b.about : b.toGo))))),
    upcoming.length > 0 && h('section', { class: 'card' },
      h('h3', { class: 'card-title' }, "When you'll get there"),
      h('p', { class: 'meta' }, 'One date each, from your trends. Rim goals stay rough until you have 3 jump tests.'),
      h('ul', { class: 'ms-list' }, ...upcoming.map(milestoneLine))),
    h('p', { class: 'meta pad' }, 'How this works: lifts and reps rise quickly at first and then slower, capped at 2% a week and halved for squats in season. Body weight follows your last four weeks. A rough vertical range uses research averages of about 5–9% over 10+ weeks of jump training.'),
  )
}
