/**
 * Home: start a workout (today's, one you choose, or one you build now), then the dashboard: this week's targets,
 * strength over time, consistency, and goals.
 */
import { go, info, state } from '../app'
import { LIBRARY } from '../catalog'
import { BENCHES, benchValue, boardFor, milestones, targetProgress, type BenchId, type Milestone } from '../benchmarks'
import { consistency, goalProgress, keyLifts, musclesThisWeek, strengthSeries, totalWorkouts, weekActivity, weekTargets } from '../dashboard'
import { GROUPS, groupOf } from '../library'
import { nextWorkout, planWeeks, programById, programProgress, schedule } from '../programs'
import { DAY_NAMES, buildSteps, uid, workoutsForDay, type Metric, type Session, type Workout } from '../model'
import { roleOf } from '../prescribe'
import { projectionLabel } from '../progress'
import { store } from '../store'
import { dateLabel, h, icon, fill, numberInput, readNumber, refill, sheet, toast } from '../ui'
import { pickExercises } from './browse'
import { checkIn } from './checkin'
import { programCard } from './programs'

/** Starts a workout straight away, without the check-in. Kept for tools and tests. */
export async function startWorkout(workout: Workout) {
  const session: Session = { id: uid('s'), workout: workout.id, workoutName: workout.name, startedAt: Date.now(), endedAt: null, sets: [] }
  await store.saveSession(session)
  await store.setActiveSession(session.id)
  state.sessions.push(session)
  go(`#/play/${session.id}`)
}

const progressOptions = () => ({ units: state.settings.units, inSeason: state.settings.inSeason })

function workoutCard(w: Workout, featured: boolean) {
  const steps = buildSteps(w)
  const names = [...new Set(w.blocks.flatMap((b) => b.items.map((i) => info(i.exercise).name)))]
  return h('article', { class: `card ${featured ? 'featured' : ''}` },
    h('h2', { class: 'card-title' }, w.name),
    h('p', { class: 'meta' }, `${names.length} exercises, ${steps.length} sets`),
    h('p', { class: 'preview' }, names.slice(0, 6).join(', ') + (names.length > 6 ? '…' : '')),
    h('div', { class: 'row' },
      h('button', { class: `btn ${featured ? 'primary' : ''}`, onclick: () => checkIn(w) }, icon('play'), 'Start workout'),
      h('a', { class: 'btn ghost', href: `#/edit/${w.id}` }, 'Edit'),
    ),
  )
}

/** Pick any saved workout, then the check-in. */
function chooseWorkout() {
  go('#/choose')
}

/** Build a workout from the library now and go to the check-in. It isn't saved unless you ask at the end. */
export function buildNow() {
  pickExercises((items) => {
    const workout: Workout = {
      id: uid('w'), name: `Today's workout`, days: [], updatedAt: Date.now(),
      blocks: items.map((it) => ({ id: uid('b'), items: [{ ...it, id: uid('i') }] })),
    }
    checkIn(workout)
  })
}

/** A small line chart of one lift's estimated max. Tap or hover to read a point. */
function sparkline(points: { at: number; value: number }[], label: string, W = 150, H = 44) {
  const P = 6
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
  svg.setAttribute('class', 'spark')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', `${label}: ${points.map((p) => `${dateLabel(p.at)} ${p.value}`).join(', ')}`)
  if (points.length < 2) return svg
  const min = Math.min(...points.map((p) => p.value)), max = Math.max(...points.map((p) => p.value))
  const t0 = points[0].at, t1 = points[points.length - 1].at
  const x = (at: number) => P + ((at - t0) / Math.max(1, t1 - t0)) * (W - 2 * P)
  const y = (v: number) => H - P - ((v - min) / Math.max(1, max - min)) * (H - 2 * P)
  const line = document.createElementNS(ns, 'polyline')
  line.setAttribute('points', points.map((p) => `${x(p.at)},${y(p.value)}`).join(' '))
  line.setAttribute('class', 'spark-line')
  const dot = document.createElementNS(ns, 'circle')
  const last = points[points.length - 1]
  dot.setAttribute('cx', String(x(last.at)))
  dot.setAttribute('cy', String(y(last.value)))
  dot.setAttribute('r', '4')
  dot.setAttribute('class', 'spark-dot')
  svg.append(line, dot)
  return svg
}




/** Shows a benchmark value in its unit: "27 in", "1.6×", "192 lb", "2.5 a week". */
function benchText(id: BenchId, v: number): string {
  const unit = BENCHES[id].unit
  if (unit === 'x') return `${v.toFixed(2).replace(/0$/, '')}×`
  if (unit === '/wk') return `${Number.isInteger(v) ? v : v.toFixed(1)} a week`
  if (unit === 'weight') return `${v} ${state.settings.units}`
  return `${v} ${unit === 'reps' ? 'reps' : unit}`
}

async function saveSettings(patch: Partial<typeof state.settings>, repaint: () => void) {
  state.settings = { ...state.settings, ...patch }
  await store.saveSettings(state.settings)
  repaint()
}

/** Log a result or set a target for one benchmark. */
async function editBench(id: BenchId, repaint: () => void) {
  const b = BENCHES[id]
  const s = state.settings
  const goal = s.goals.find((g) => g.kind === id)
  const unitWord = b.unit === 'weight' ? s.units : b.unit === 'x' ? '× body weight' : b.unit === '/wk' ? 'a week' : b.unit
  const result = b.logged ? numberInput({ 'aria-label': `Today's ${b.label.toLowerCase()} in ${unitWord}`, placeholder: id === 'bodyweight' ? '190' : '28' }) : null
  const target = numberInput({ value: goal ? String(goal.value) : '', 'aria-label': `Target in ${unitWord}`, placeholder: id === 'strength' ? '1.5' : id === 'bodyweight' ? '185' : '30' })
  const answer = await sheet(b.label, [
    h('p', { class: 'meta' }, b.how),
    result && h('label', {}, h('span', {}, `Today's result (${unitWord})`), result),
    h('label', {}, h('span', {}, `Target (${unitWord}, optional)`), target),
  ], [{ label: 'Save', value: 'save', kind: 'primary' }])
  if (answer !== 'save') return
  const value = result ? readNumber(result) : null
  const t = readNumber(target)
  const goals = s.goals.filter((g) => g.kind !== id)
  if (t != null && t > 0) goals.push({ id: goal?.id ?? uid('g'), kind: id, value: t })
  await saveSettings({ goals, metrics: value != null && b.logged ? [...s.metrics, { kind: id as Metric['kind'], value, at: Date.now() }] : s.metrics }, repaint)
  toast(value != null ? 'Logged' : 'Saved')
}

/** The fixed set of tests with your best, the change since your first, and an optional target. */
function benchmarksCard(repaint: () => void) {
  const s = state.settings
  const liftGoals = s.goals.filter((g) => g.kind === 'lift')
  return h('section', { class: 'widget-card' },
    h('h2', { class: 'card-title' }, 'Benchmarks'),
    h('p', { class: 'meta' }, s.plays ? 'Test days fill these in. Tap one to log a result or set a target.' : 'Tap one to log a result or set a target.'),
    h('ul', { class: 'bench-list' }, ...boardFor(s.plays).map((id) => {
      const b = BENCHES[id]
      const v = benchValue(id, state.sessions, s.metrics)
      const goal = s.goals.find((g) => g.kind === id)
      const change = v.current != null && v.first != null ? v.current - v.first : 0
      const better = b.higherIsBetter ? change > 0 : change < 0
      const pct = goal ? targetProgress(v, goal.value, b.higherIsBetter) : 0
      return h('li', {}, h('button', { class: 'bench-row', onclick: () => editBench(id, repaint) },
        h('span', { class: 'bench-top' },
          h('span', { class: 'bench-name' }, b.label),
          h('span', { class: 'bench-num' }, v.current == null ? '—' : benchText(id, v.current))),
        h('small', { class: 'meta' },
          v.current == null ? (v.detail ?? (b.logged ? 'Tap to log your first result' : 'Shows up once you log it in a workout'))
            : [change && better ? `${change > 0 ? '+' : '−'}${benchText(id, Math.abs(Math.round(change * 100) / 100))} since first` : '', v.detail, goal && `Target ${benchText(id, goal.value)}`].filter(Boolean).join(' · ')),
        goal && h('span', { class: 'pbar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pct * 100), 'aria-label': `${b.label} target` },
          h('span', { style: `width:${Math.round(pct * 100)}%` }))))
    })),
    liftGoals.length > 0 && h('ul', { class: 'bench-list' }, ...liftGoals.map((g) => {
      const p = goalProgress(g, state.sessions, s.metrics)
      const name = info(g.exercise ?? '').name
      return h('li', { class: 'bench-row static' },
        h('span', { class: 'bench-top' }, h('span', { class: 'bench-name' }, `${name} · ${g.value} ${s.units}`),
          h('button', { class: 'link-btn', onclick: () => {
            const before = s.goals
            void saveSettings({ goals: before.filter((x) => x.id !== g.id) }, repaint)
            toast('Target removed', { label: 'Undo', run: () => void saveSettings({ goals: before }, repaint) })
          } }, 'Remove')),
        h('small', { class: 'meta' }, p.current == null ? 'No sets logged yet' : p.done ? 'Done ✓' : `${p.current} ${s.units} now`),
        h('span', { class: 'pbar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(p.pct * 100), 'aria-label': `${name} target` },
          h('span', { style: `width:${Math.round(p.pct * 100)}%` })))
    })),
    h('button', { class: 'link-btn', onclick: () => addLiftTarget(repaint) }, '+ Lift target'),
  )
}

async function addLiftTarget(repaint: () => void) {
  const mains = LIBRARY.filter((e) => roleOf(e.id) === 'main').sort((a, b) => a.name.localeCompare(b.name))
  const lift = h('select', { 'aria-label': 'Lift' }, ...mains.map((e) => h('option', { value: e.id }, e.name)))
  lift.value = keyLifts(state.sessions)[0] ?? 'barbell-squat'
  const value = numberInput({ placeholder: '315', 'aria-label': `Target in ${state.settings.units}` })
  const ok = await sheet('Lift target', [
    h('label', {}, h('span', {}, 'Lift'), lift),
    h('label', {}, h('span', {}, `Best single rep (${state.settings.units}), estimated from your sets`), value),
  ], [{ label: 'Add target', value: 'add', kind: 'primary' }])
  const v = ok === 'add' ? readNumber(value) : null
  if (v == null) return
  await saveSettings({ goals: [...state.settings.goals, { id: uid('g'), kind: 'lift', exercise: lift.value, value: v }] }, repaint)
}

function milestoneRow(x: Milestone) {
  return h('li', { class: `milestone ${x.done ? 'done' : ''}` },
    h('span', { class: 'ms-badge', 'aria-hidden': 'true' }, x.done ? icon('check') : String(Math.round(x.progress * 100))),
    h('span', { class: 'grow' }, h('strong', {}, x.title), h('small', {}, x.done ? 'Earned' : x.toGo)))
}

/** Preset goals that unlock by themselves: the next few, then everything in a sheet. */
function milestonesCard() {
  const s = state.settings
  const all = milestones({ plays: s.plays, reach: s.reach, sessions: state.sessions, metrics: s.metrics })
  const earned = all.filter((x) => x.done)
  // The next one up in each area (the easiest not yet earned), rim goals first.
  const next = (['Rim', 'Strength', 'Fitness', 'Consistency'] as const)
    .map((g) => all.find((x) => x.group === g && !x.done)).filter((x): x is Milestone => !!x).slice(0, 3)
  return h('section', { class: 'widget-card' },
    h('div', { class: 'row between' }, h('h2', { class: 'card-title' }, 'Milestones'), h('span', { class: 'meta' }, `${earned.length} of ${all.length}`)),
    h('ul', { class: 'ms-list' }, ...next.map(milestoneRow)),
    h('button', { class: 'link-btn', onclick: () => void sheet('Milestones',
      (['Rim', 'Strength', 'Fitness', 'Consistency'] as const).filter((g) => all.some((x) => x.group === g)).map((g) =>
        h('section', {}, h('h3', { class: 'level-head' }, g), h('ul', { class: 'ms-list' }, ...all.filter((x) => x.group === g).map(milestoneRow)))),
      [], { cancelLabel: 'Close' }) }, `See all ${all.length}`),
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** A ring for progress: 0 to 1. */
function ring(pct: number, label: string, size = 96) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const r = size / 2 - 8, c = 2 * Math.PI * r
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`)
  svg.setAttribute('class', 'pring')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', label)
  for (const [cls, dash] of [['pring-track', c], ['pring-fill', pct * c]] as const) {
    if (dash <= 0) continue
    const circle = document.createElementNS(ns, 'circle')
    circle.setAttribute('cx', String(size / 2))
    circle.setAttribute('cy', String(size / 2))
    circle.setAttribute('r', String(r))
    circle.setAttribute('class', cls)
    circle.setAttribute('stroke-dasharray', `${dash} ${c}`)
    circle.setAttribute('transform', `rotate(-90 ${size / 2} ${size / 2})`)
    svg.append(circle)
  }
  return svg
}

/** Your week: a bar per day for sets logged, tap one to see what you did. */
/** What each day of the week is: from your program's schedule, or the days your saved workouts are planned on. */
function dayPlan(day: number): { kind: 'lift' | 'game' | 'rest'; name?: string } {
  const a = state.settings.program
  const p = a && programById(a.id)
  if (a && p) {
    if (state.settings.plays && a.gameDays.includes(day)) return { kind: 'game' }
    const slot = schedule(p, a.liftDays, a.gameDays).find((x) => x.day === day)
    return slot ? { kind: 'lift', name: p.days[slot.template].name } : { kind: 'rest' }
  }
  const w = workoutsForDay(state.workouts, day)[0]
  return w ? { kind: 'lift', name: w.name } : { kind: 'rest' }
}

function weekCard() {
  const days = weekActivity(state.sessions)
  const max = Math.max(10, ...days.map((d) => d.sets))
  const c = consistency(state.sessions, state.workouts, Date.now(), state.settings.program?.liftDays)
  const now = Date.now()
  const detail = h('p', { class: 'meta day-detail' }, 'Tap a day to see what you did or what is planned.')
  const describe = (d: (typeof days)[number]) => {
    const name = DAY_NAMES[new Date(d.start).getDay()]
    if (d.sets) return `${name}: ${d.names.join(', ')} · ${d.sets} sets`
    const plan = dayPlan(new Date(d.start).getDay())
    const future = d.start + 864e5 > now
    if (plan.kind === 'game') return `${name}: game day`
    if (plan.kind === 'lift') return future ? `${name}: planned, ${plan.name}` : `${name}: missed, ${plan.name}`
    return `${name}: rest day`
  }
  return h('section', { class: 'widget-card' },
    h('div', { class: 'row between' }, h('h2', { class: 'card-title' }, 'Your week'), h('span', { class: 'meta' }, c.streak ? `${c.streak} week streak` : plural(totalWorkouts(state.sessions), 'workout') + ' all time')),
    h('p', { class: 'big-num' }, String(c.done), h('span', {}, ` of ${c.planned} workouts`)),
    h('div', { class: 'week-bars' }, ...days.map((d) => {
      const name = DAY_NAMES[new Date(d.start).getDay()]
      const plan = dayPlan(new Date(d.start).getDay())
      return h('button', {
        class: `wbar ${d.today ? 'today' : ''} ${d.sets ? 'on' : ''} ${!d.sets && plan.kind === 'lift' ? 'planned' : ''} ${plan.kind === 'game' ? 'game' : ''}`,
        'aria-label': describe(d),
        onclick: () => { detail.textContent = describe(d) },
      }, h('span', { class: 'wbar-fill', style: `height:${Math.round((d.sets / max) * 100)}%` }), h('span', { class: 'wbar-label' }, name[0]))
    })),
    detail,
  )
}

function programWidget() {
  const a = state.settings.program
  const p = a && programById(a.id)
  if (!a || !p) {
    return h('section', { class: 'widget-card' }, h('h2', { class: 'card-title' }, 'Program'),
      h('p', { class: 'meta' }, 'Follow a plan for 3 to 16 weeks. Sets, reps and weights adjust as you go.'),
      h('a', { class: 'btn primary', href: '#/choose' }, 'Browse programs'))
  }
  const prog = programProgress(a, state.sessions)
  const next = nextWorkout(a, state.sessions, state.settings.defaultRest)
  return h('section', { class: 'widget-card' },
    h('div', { class: 'row between' }, h('h2', { class: 'card-title' }, p.name), h('span', { class: 'meta' }, `Week ${prog.week} of ${planWeeks(p, a.weeks).length}`)),
    h('div', { class: 'pring-row' },
      h('div', { class: 'pring-wrap' }, ring(prog.pct, `${Math.round(prog.pct * 100)}% done`, 120), h('span', { class: 'pring-num' }, `${Math.round(prog.pct * 100)}%`)),
      h('div', {}, h('p', { class: 'big-num' }, String(prog.done), h('span', {}, ` of ${prog.total}`)), h('p', { class: 'meta' }, 'workouts done'),
        next && h('p', { class: 'meta' }, `Next: ${next.name.split(' · ').slice(1).join(' · ')}`))),
  )
}

function strengthCard() {
  const lifts = keyLifts(state.sessions, 4)
  const body = h('div', {})
  const paint = (id: string) => {
    const series = strengthSeries(state.sessions, id).slice(-16)
    const now = series[series.length - 1]?.value ?? 0
    const change = now - (series[0]?.value ?? now)
    refill(body,
      h('div', { class: 'chips' }, ...lifts.map((l) => h('button', { class: 'chip choice', 'aria-pressed': String(l === id), onclick: () => paint(l) }, info(l).name))),
      h('p', { class: 'big-num' }, `${now}`, h('span', {}, ` ${state.settings.units} best single, estimated`)),
      series.length > 1 ? sparkline(series, info(id).name, 320, 110) : h('p', { class: 'meta' }, 'One more session and your trend line starts.'),
      series.length > 1 && h('p', { class: `meta ${change >= 0 ? 'up' : ''}` }, `${change >= 0 ? '+' : ''}${change} ${state.settings.units} since ${dateLabel(series[0].at)}`),
    )
  }
  if (lifts.length) paint(lifts[0])
  return h('section', { class: 'widget-card' }, h('h2', { class: 'card-title' }, 'Progression'),
    lifts.length ? body : h('p', { class: 'meta' }, 'Log lifts with weight and your progression shows up here.'))
}

function targetsCard() {
  const a = state.settings.program
  const next = a ? nextWorkout(a, state.sessions, state.settings.defaultRest) : null
  const targets = weekTargets(state.workouts, state.sessions, progressOptions(), Date.now(), next).slice(0, 5)
  return h('section', { class: 'widget-card' },
    h('div', { class: 'row between' }, h('h2', { class: 'card-title' }, 'Next targets'), h('span', { class: 'meta' }, state.settings.inSeason ? 'In season' : 'Off season')),
    targets.length === 0 && h('p', { class: 'meta' }, 'Start a program, or plan a workout on days of the week, to see your next weights here.'),
    h('ul', { class: 'targets' }, ...targets.map((t) => h('li', { class: t.met ? 'met' : '' },
      h('span', { class: 'grow' }, h('strong', {}, info(t.exercise).name)),
      h('span', { class: 'target-num' }, t.met ? '✓ ' : '', `${t.item.sets} x `, projectionLabel(t.projection, t.item.unit, state.settings.units))))),
  )
}

function musclesCard() {
  const rows = musclesThisWeek(state.sessions, groupOf)
  const max = Math.max(1, ...rows.map((r) => r.sets))
  const missing = ['legs', 'posterior', 'back', 'chest', 'shoulders', 'core'].filter((g) => !rows.some((r) => r.group === g))
  return h('section', { class: 'widget-card' },
    h('h2', { class: 'card-title' }, 'Muscles this week'),
    rows.length === 0 && h('p', { class: 'meta' }, 'Sets you log show up here by muscle group.'),
    h('ul', { class: 'hbars' }, ...rows.slice(0, 6).map((r) => h('li', {},
      h('span', { class: 'hbar-label' }, GROUPS[r.group]?.label ?? r.group),
      h('span', { class: 'hbar' }, h('span', { style: `width:${Math.round((r.sets / max) * 100)}%` })),
      h('span', { class: 'hbar-num' }, String(r.sets))))),
    rows.length > 0 && missing.length > 0 && h('p', { class: 'meta' }, `Not trained yet: ${missing.map((g) => GROUPS[g].label.toLowerCase()).join(', ')}`),
  )
}


/** The line under the date: what today is for you. */
function todayLine(): { title: string; sub?: string } {
  const day = new Date().getDay()
  const a = state.settings.program
  if (a) {
    const plan = dayPlan(day)
    if (plan.kind === 'lift') return { title: 'Training day', sub: plan.name }
    const nextLift = [1, 2, 3, 4, 5, 6, 7].map((k) => (day + k) % 7).find((d) => a.liftDays.includes(d))
    const sub = nextLift != null ? `Next lift: ${DAY_NAMES[nextLift]}` : undefined
    if (plan.kind === 'game') return { title: 'Game day', sub: `Rest your legs. ${sub ?? ''}`.trim() }
    return { title: 'Rest day', sub }
  }
  return workoutsForDay(state.workouts, day).length ? { title: 'Training day' } : { title: 'Ready when you are' }
}

/** Swipeable stat cards (a grid on desktop), announced as a carousel with labelled dots. */
function statCards(repaint: () => void) {
  const cards = [weekCard(), ...(state.settings.program ? [programWidget()] : []), benchmarksCard(repaint), milestonesCard(), strengthCard(), targetsCard(), musclesCard()]
  const titles = cards.map((c) => c.querySelector('h2')?.textContent ?? 'Stats')
  cards.forEach((c, i) => {
    c.setAttribute('role', 'group')
    c.setAttribute('aria-roledescription', 'slide')
    c.setAttribute('aria-label', `${i + 1} of ${cards.length}: ${titles[i]}`)
  })
  const track = h('div', { class: 'carousel', role: 'region', 'aria-roledescription': 'carousel', 'aria-label': 'Your stats' }, ...cards)
  const dots = h('div', { class: 'carousel-dots' }, ...cards.map((c, i) => h('button', {
    class: i === 0 ? 'on' : '', 'aria-label': `Show ${titles[i]}`,
    onclick: () => track.scrollTo({ left: c.offsetLeft - track.offsetLeft - 16, behavior: 'smooth' }),
  })))
  track.addEventListener('scroll', () => {
    const i = Math.round(track.scrollLeft / (track.firstElementChild as HTMLElement).offsetWidth)
    dots.querySelectorAll('button').forEach((d, k) => d.classList.toggle('on', k === i))
  }, { passive: true })
  return [h('h2', { class: 'section' }, 'Your stats'), track, dots]
}

export function renderToday(root: HTMLElement) {
  const paint = () => {
    const day = new Date().getDay()
    const a = state.settings.program
    const planned = workoutsForDay(state.workouts, day)
    const open = state.sessions.find((s) => s.endedAt == null && s.sets.length)
    const firstRun = !a && totalWorkouts(state.sessions) === 0 && state.workouts.length === 0 && !open
    const line = todayLine()
    refill(root)
    fill(root,
      h('header', { class: 'hero' },
        h('h1', {}, open ? 'Workout in progress' : line.title),
        h('p', { class: 'meta hero-sub' }, [new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), line.sub].filter(Boolean).join(' · '))),
      open && h('article', { class: 'card resume' },
        h('h2', { class: 'card-title' }, open.workoutName),
        h('p', { class: 'meta' }, `${plural(open.sets.length, 'set')} logged`),
        h('a', { class: 'btn primary', href: `#/play/${open.id}` }, 'Continue')),
      // A new user sees one clear way to start; the stats wait until there is something to show.
      firstRun && h('article', { class: 'card featured first-run' },
        h('h2', { class: 'card-title' }, 'Start with a program'),
        h('p', { class: 'meta' }, 'Pick a plan for 3 to 16 weeks and the days you train. Every session adjusts to how you feel and the equipment you have.'),
        h('a', { class: 'btn primary wide', href: '#/choose' }, 'Browse programs'),
        h('button', { class: 'btn ghost wide', onclick: buildNow }, 'Or build a single workout')),
      !firstRun && programCard(),
      ...(!a ? planned.map((w) => workoutCard(w, true)) : []),
      a && planned.length > 0 && h('details', { class: 'card other-today' },
        h('summary', {}, `Also planned today: ${planned.map((w) => w.name).join(', ')}`),
        ...planned.map((w) => workoutCard(w, false))),
      !firstRun && h('div', { class: 'start-choices' },
        h('button', { class: 'choice-card', onclick: chooseWorkout }, h('strong', {}, 'Choose a workout'), h('span', {}, 'Programs and your saved workouts')),
        h('button', { class: 'choice-card', onclick: buildNow }, h('strong', {}, 'Build one now'), h('span', {}, 'Pick muscle groups and exercises'))),
      ...(!firstRun ? statCards(paint) : []),
    )
  }
  paint()
}
