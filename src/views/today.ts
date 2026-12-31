/**
 * Home: start a workout (today's, one you choose, or one you build now), then the dashboard: this week's targets,
 * strength over time, consistency, and goals.
 */
import { go, info, reload, state } from '../app'
import { LIBRARY } from '../catalog'
import { consistency, goalProgress, keyLifts, strengthSeries, weekStart, weekTargets } from '../dashboard'
import { DAY_NAMES, buildSteps, formatDuration, uid, workoutsForDay, type GoalTarget, type Session, type Workout } from '../model'
import { roleOf } from '../prescribe'
import { projectionLabel } from '../progress'
import { store } from '../store'
import { dateLabel, h, icon, fill, numberInput, readNumber, refill, sheet, toast } from '../ui'
import { pickExercises } from './browse'
import { checkIn } from './checkin'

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
    h('h3', {}, w.name),
    h('p', { class: 'meta' }, `${names.length} exercises, ${steps.length} sets`),
    h('p', { class: 'preview' }, names.slice(0, 6).join(', ') + (names.length > 6 ? '…' : '')),
    h('div', { class: 'row' },
      h('button', { class: `btn ${featured ? 'primary' : ''}`, onclick: () => checkIn(w) }, icon('play'), 'Start workout'),
      h('a', { class: 'btn ghost', href: `#/workout/${w.id}` }, 'Edit'),
    ),
  )
}

/** Pick any saved workout, then the check-in. */
async function chooseWorkout() {
  if (!state.workouts.length) return toast('No saved workouts yet. Build one now instead.')
  const choice = await sheet('Choose a workout', h('p', { class: 'meta' }, 'The check-in comes next: where it hurts, how long, and your equipment.'),
    state.workouts.map((w) => ({ label: w.name, value: w.id })))
  const w = state.workouts.find((x) => x.id === choice)
  if (w) checkIn(w)
}

/** Build a workout from the library now, save it, then the check-in. */
function buildNow() {
  pickExercises(async (items) => {
    const workout: Workout = {
      id: uid('w'), name: `Built ${dateLabel(Date.now())}`, days: [], updatedAt: Date.now(),
      blocks: items.map((it) => ({ id: uid('b'), items: [{ ...it, id: uid('i') }] })),
    }
    await store.saveWorkout(workout)
    await reload()
    toast('Saved to your workouts')
    checkIn(workout)
  })
}

/** A small line chart of one lift's estimated max. Tap or hover to read a point. */
function sparkline(points: { at: number; value: number }[], label: string) {
  const W = 150, H = 44, P = 4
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

function strengthWidget() {
  const lifts = keyLifts(state.sessions)
  if (!lifts.length) {
    return h('section', { class: 'card widget' }, h('h3', {}, 'Strength'),
      h('p', { class: 'meta' }, 'Log a few lifts with weight and your trend shows up here.'))
  }
  return h('section', { class: 'card widget' },
    h('div', { class: 'row between' }, h('h3', {}, 'Strength'), h('span', { class: 'meta' }, 'Estimated max')),
    ...lifts.map((id) => {
      const series = strengthSeries(state.sessions, id).slice(-12)
      const now = series[series.length - 1]?.value ?? 0
      const first = series[0]?.value ?? now
      const change = now - first
      const readout = h('span', { class: 'spark-read' }, `${now} ${state.settings.units}`)
      const chart = sparkline(series, info(id).name)
      // Read any point by touching or hovering the chart.
      chart.addEventListener('pointermove', (e) => {
        const box = chart.getBoundingClientRect()
        const i = Math.round(((e.clientX - box.left) / box.width) * (series.length - 1))
        const p = series[Math.max(0, Math.min(series.length - 1, i))]
        if (p) readout.textContent = `${p.value} ${state.settings.units} · ${dateLabel(p.at)}`
      })
      chart.addEventListener('pointerleave', () => { readout.textContent = `${now} ${state.settings.units}` })
      return h('div', { class: 'lift-row' },
        h('div', { class: 'grow' }, h('strong', {}, info(id).name), readout,
          series.length > 1 && h('small', { class: change >= 0 ? 'up' : 'down' }, `${change >= 0 ? '+' : ''}${change} since ${dateLabel(series[0].at)}`)),
        chart)
    }),
  )
}

function weekWidget() {
  const targets = weekTargets(state.workouts, state.sessions, progressOptions())
  if (!targets.length) return null
  return h('section', { class: 'card widget' },
    h('div', { class: 'row between' }, h('h3', {}, "This week's targets"), h('span', { class: 'meta' }, state.settings.inSeason ? 'In season' : 'Off season')),
    h('ul', { class: 'targets' }, ...targets.map((t) => h('li', { class: t.met ? 'met' : '' },
      h('span', { class: 'grow' },
        h('strong', {}, info(t.exercise).name),
        h('small', {}, t.met ? `Done this week · next: ${t.projection.text}` : t.projection.reason === 'first' ? `No history yet · ${t.workout}` : t.projection.text)),
      h('span', { class: 'target-num' }, t.met ? '✓ ' : '', `${t.item.sets} x `, projectionLabel(t.projection, t.item.unit, state.settings.units))))),
  )
}

function consistencyWidget() {
  const c = consistency(state.sessions, state.workouts)
  const from = weekStart(Date.now())
  const days = Array.from({ length: 7 }, (_, i) => from + i * 864e5)
  const trained = (d: number) => state.sessions.some((s) => s.endedAt != null && s.sets.length && s.startedAt >= d && s.startedAt < d + 864e5)
  return h('section', { class: 'card widget' },
    h('div', { class: 'row between' }, h('h3', {}, 'Consistency'),
      h('span', { class: 'meta' }, c.streak ? `${c.streak} week streak` : 'Start a streak')),
    h('p', { class: 'big-num' }, `${c.done}`, h('span', {}, ` of ${c.planned} workouts this week`)),
    h('div', { class: 'week-dots', 'aria-label': 'Days trained this week' },
      ...days.map((d) => h('span', { class: `day-dot ${trained(d) ? 'on' : ''} ${new Date(d).toDateString() === new Date().toDateString() ? 'today' : ''}`, title: DAY_NAMES[new Date(d).getDay()] },
        DAY_NAMES[new Date(d).getDay()][0]))),
  )
}

const GOAL_KIND: Record<GoalTarget['kind'], string> = { lift: 'Lift', vertical: 'Vertical jump', bodyweight: 'Body weight' }

function goalsWidget(repaint: () => void) {
  const s = state.settings
  const unitOf = (g: GoalTarget) => (g.kind === 'vertical' ? 'in' : s.units)
  const save = async (patch: Partial<typeof s>) => {
    state.settings = { ...state.settings, ...patch }
    await store.saveSettings(state.settings)
    repaint()
  }
  const logMetric = async (kind: 'vertical' | 'bodyweight') => {
    const input = numberInput({ placeholder: kind === 'vertical' ? '28' : '190', 'aria-label': kind === 'vertical' ? 'Vertical jump in inches' : `Body weight in ${s.units}` })
    const ok = await sheet(kind === 'vertical' ? 'Log vertical jump' : 'Log body weight', h('label', {}, h('span', {}, kind === 'vertical' ? 'Inches' : s.units), input), [{ label: 'Save', value: 'save', kind: 'primary' }])
    const v = ok === 'save' ? readNumber(input) : null
    if (v == null) return
    await save({ metrics: [...state.settings.metrics, { kind, value: v, at: Date.now() }] })
    toast('Logged')
  }
  const addGoal = async () => {
    const kind = h('select', { 'aria-label': 'Goal type' }, ...Object.entries(GOAL_KIND).map(([k, label]) => h('option', { value: k }, label)))
    const mains = LIBRARY.filter((e) => roleOf(e.id) === 'main').sort((a, b) => a.name.localeCompare(b.name))
    const lift = h('select', { 'aria-label': 'Lift' }, ...mains.map((e) => h('option', { value: e.id }, e.name)))
    lift.value = keyLifts(state.sessions)[0] ?? 'barbell-squat'
    const liftField = h('label', {}, h('span', {}, 'Lift (goal is an estimated one-rep max)'), lift)
    const value = numberInput({ placeholder: '315', 'aria-label': 'Target' })
    kind.addEventListener('change', () => { liftField.hidden = kind.value !== 'lift' })
    const ok = await sheet('New goal', [h('label', {}, h('span', {}, 'Type'), kind), liftField, h('label', {}, h('span', {}, 'Target'), value)], [{ label: 'Add goal', value: 'add', kind: 'primary' }])
    const v = ok === 'add' ? readNumber(value) : null
    if (v == null) return
    const goal: GoalTarget = { id: uid('g'), kind: kind.value as GoalTarget['kind'], value: v, exercise: kind.value === 'lift' ? lift.value : undefined }
    await save({ goals: [...state.settings.goals, goal] })
  }
  const removeGoal = async (g: GoalTarget) => save({ goals: state.settings.goals.filter((x) => x.id !== g.id) })

  return h('section', { class: 'card widget' },
    h('div', { class: 'row between' }, h('h3', {}, 'Goals'),
      h('button', { class: 'btn ghost small-btn', onclick: addGoal }, icon('plus'), 'Goal')),
    s.goals.length === 0 && h('p', { class: 'meta' }, 'Add a goal: a lift like squat 315, your vertical jump, or body weight.'),
    ...s.goals.map((g) => {
      const p = goalProgress(g, state.sessions, s.metrics)
      const name = g.kind === 'lift' ? info(g.exercise ?? '').name : GOAL_KIND[g.kind]
      return h('div', { class: 'goal' },
        h('div', { class: 'row between' },
          h('strong', {}, `${name} · ${g.value} ${unitOf(g)}`),
          h('span', { class: 'meta' }, p.current == null ? 'No data yet' : p.done ? 'Done ✓' : `${p.current} ${unitOf(g)} now`)),
        h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(p.pct * 100), 'aria-label': `${name} goal` },
          h('span', { style: `width:${Math.round(p.pct * 100)}%` })),
        h('div', { class: 'row' },
          g.kind !== 'lift' && h('button', { class: 'link-btn', onclick: () => logMetric(g.kind as 'vertical' | 'bodyweight') }, g.kind === 'vertical' ? 'Log a jump' : 'Log weight'),
          h('button', { class: 'link-btn', onclick: () => removeGoal(g) }, 'Remove')),
      )
    }),
  )
}

export function renderToday(root: HTMLElement) {
  const paint = () => {
    const day = new Date().getDay()
    const planned = workoutsForDay(state.workouts, day)
    const open = state.sessions.find((s) => s.endedAt == null && s.sets.length)
    const last = [...state.sessions].filter((s) => s.endedAt).sort((a, b) => b.startedAt - a.startedAt)[0]
    refill(root)
    fill(root,
      h('header', { class: 'hero' },
        h('p', { class: 'eyebrow' }, DAY_NAMES[day]),
        h('h1', {}, planned.length ? 'Training day' : 'Ready when you are'),
        last && h('p', { class: 'meta' }, `Last session: ${last.workoutName}, ${dateLabel(last.startedAt)}, ${formatDuration((last.endedAt ?? last.startedAt) - last.startedAt)}`),
      ),
      open && h('article', { class: 'card resume' },
        h('h3', {}, 'Workout in progress'),
        h('p', { class: 'meta' }, `${open.workoutName}: ${open.sets.length} sets logged`),
        h('a', { class: 'btn primary', href: `#/play/${open.id}` }, 'Continue'),
      ),
      ...planned.map((w) => workoutCard(w, true)),
      h('div', { class: 'start-choices' },
        h('button', { class: 'choice-card', onclick: chooseWorkout }, h('strong', {}, 'Choose a workout'), h('span', {}, 'Your saved and pre-made workouts')),
        h('button', { class: 'choice-card', onclick: buildNow }, h('strong', {}, 'Build one now'), h('span', {}, 'Pick muscle groups and exercises'))),
      weekWidget(),
      strengthWidget(),
      consistencyWidget(),
      goalsWidget(paint),
    )
  }
  paint()
}
