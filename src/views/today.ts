/**
 * Home: start a workout (today's, one you choose, or one you build now), then the dashboard: this week's targets,
 * strength over time, consistency, and goals.
 */
import { go, info, reload, state } from '../app'
import { LIBRARY } from '../catalog'
import { consistency, goalProgress, keyLifts, musclesThisWeek, strengthSeries, totalWorkouts, weekActivity, weekTargets } from '../dashboard'
import { GROUPS, groupOf } from '../library'
import { planWeeks, programById, programProgress } from '../programs'
import { DAY_NAMES, buildSteps, uid, workoutsForDay, type GoalTarget, type Session, type Workout } from '../model'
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
function chooseWorkout() {
  go('#/choose')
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
function weekCard() {
  const days = weekActivity(state.sessions)
  const max = Math.max(10, ...days.map((d) => d.sets))
  const c = consistency(state.sessions, state.workouts)
  const detail = h('p', { class: 'meta day-detail' }, 'Tap a day to see what you did.')
  return h('section', { class: 'widget-card' },
    h('div', { class: 'row between' }, h('h3', {}, 'Your week'), h('span', { class: 'meta' }, c.streak ? `${c.streak} week streak` : plural(totalWorkouts(state.sessions), 'workout') + ' all time')),
    h('p', { class: 'big-num' }, String(c.done), h('span', {}, ` of ${c.planned} workouts`)),
    h('div', { class: 'week-bars' }, ...days.map((d) => {
      const name = DAY_NAMES[new Date(d.start).getDay()]
      return h('button', {
        class: `wbar ${d.today ? 'today' : ''} ${d.sets ? 'on' : ''}`, 'aria-label': `${name}: ${d.sets ? `${d.sets} sets, ${d.names.join(', ')}` : 'rest'}`,
        onclick: () => { detail.textContent = d.sets ? `${name}: ${d.names.join(', ')} · ${d.sets} sets` : `${name}: rest day` },
      }, h('span', { class: 'wbar-fill', style: `height:${Math.round((d.sets / max) * 100)}%` }), h('span', { class: 'wbar-label' }, name[0]))
    })),
    detail,
  )
}

function programWidget() {
  const a = state.settings.program
  const p = a && programById(a.id)
  if (!a || !p) {
    return h('section', { class: 'widget-card' }, h('h3', {}, 'Program'),
      h('p', { class: 'meta' }, 'Follow a plan for 3 to 16 weeks. Sets, reps and weights adjust as you go.'),
      h('a', { class: 'btn primary', href: '#/choose' }, 'Browse programs'))
  }
  const prog = programProgress(a, state.sessions)
  return h('section', { class: 'widget-card' },
    h('div', { class: 'row between' }, h('h3', {}, p.name), h('span', { class: 'meta' }, `Week ${prog.week} of ${planWeeks(p, a.weeks).length}`)),
    h('div', { class: 'pring-row' },
      h('div', { class: 'pring-wrap' }, ring(prog.pct, `${Math.round(prog.pct * 100)}% done`, 120), h('span', { class: 'pring-num' }, `${Math.round(prog.pct * 100)}%`)),
      h('div', {}, h('p', { class: 'big-num' }, String(prog.done), h('span', {}, ` of ${prog.total}`)), h('p', { class: 'meta' }, 'workouts done'),
        h('p', { class: 'meta' }, plural(totalWorkouts(state.sessions), 'workout') + ' all time'))),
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
      h('p', { class: 'big-num' }, `${now}`, h('span', {}, ` ${state.settings.units} est. max`)),
      series.length > 1 ? sparkline(series, info(id).name, 320, 110) : h('p', { class: 'meta' }, 'One more session and your trend line starts.'),
      series.length > 1 && h('p', { class: `meta ${change >= 0 ? 'up' : ''}` }, `${change >= 0 ? '+' : ''}${change} ${state.settings.units} since ${dateLabel(series[0].at)}`),
    )
  }
  if (lifts.length) paint(lifts[0])
  return h('section', { class: 'widget-card' }, h('h3', {}, 'Progression'),
    lifts.length ? body : h('p', { class: 'meta' }, 'Log lifts with weight and your progression shows up here.'))
}

function targetsCard() {
  const targets = weekTargets(state.workouts, state.sessions, progressOptions()).slice(0, 5)
  return h('section', { class: 'widget-card' },
    h('div', { class: 'row between' }, h('h3', {}, 'Next targets'), h('span', { class: 'meta' }, state.settings.inSeason ? 'In season' : 'Off season')),
    targets.length === 0 && h('p', { class: 'meta' }, 'Plan workouts on days of the week to see targets.'),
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
    h('h3', {}, 'Muscles this week'),
    rows.length === 0 && h('p', { class: 'meta' }, 'Sets you log show up here by muscle group.'),
    h('ul', { class: 'hbars' }, ...rows.slice(0, 6).map((r) => h('li', {},
      h('span', { class: 'hbar-label' }, GROUPS[r.group]?.label ?? r.group),
      h('span', { class: 'hbar' }, h('span', { style: `width:${Math.round((r.sets / max) * 100)}%` })),
      h('span', { class: 'hbar-num' }, String(r.sets))))),
    rows.length > 0 && missing.length > 0 && h('p', { class: 'meta' }, `Not trained yet: ${missing.map((g) => GROUPS[g].label.toLowerCase()).join(', ')}`),
  )
}

function goalsCard(repaint: () => void) {
  const card = goalsWidget(repaint)
  card.classList.remove('card', 'widget')
  card.classList.add('widget-card')
  return card
}

export function renderToday(root: HTMLElement) {
  const paint = () => {
    const day = new Date().getDay()
    const planned = workoutsForDay(state.workouts, day)
    const open = state.sessions.find((s) => s.endedAt == null && s.sets.length)
    const cards = [weekCard(), programWidget(), strengthCard(), targetsCard(), musclesCard(), goalsCard(paint)]
    const dots = h('div', { class: 'carousel-dots', 'aria-hidden': 'true' }, ...cards.map((_, i) => h('span', { class: i === 0 ? 'on' : '' })))
    const track = h('div', { class: 'carousel', 'aria-label': 'Your stats. Swipe for more.' }, ...cards)
    track.addEventListener('scroll', () => {
      const i = Math.round(track.scrollLeft / (track.firstElementChild as HTMLElement).offsetWidth)
      dots.querySelectorAll('span').forEach((d, k) => d.classList.toggle('on', k === i))
    }, { passive: true })
    refill(root)
    fill(root,
      h('header', { class: 'hero' },
        h('p', { class: 'eyebrow' }, `${DAY_NAMES[day]}, ${new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`),
        h('h1', {}, planned.length || state.settings.program ? 'Training day' : 'Ready when you are')),
      track, dots,
      open && h('article', { class: 'card resume' },
        h('h3', {}, 'Workout in progress'),
        h('p', { class: 'meta' }, `${open.workoutName}: ${open.sets.length} sets logged`),
        h('a', { class: 'btn primary', href: `#/play/${open.id}` }, 'Continue')),
      programCard(),
      ...planned.map((w) => workoutCard(w, !state.settings.program)),
      h('div', { class: 'start-choices' },
        h('button', { class: 'choice-card', onclick: chooseWorkout }, h('strong', {}, 'Choose a workout'), h('span', {}, 'Programs and your saved workouts')),
        h('button', { class: 'choice-card', onclick: buildNow }, h('strong', {}, 'Build one now'), h('span', {}, 'Pick muscle groups and exercises'))),
    )
  }
  paint()
}
