import { go, info, state } from '../app'
import { DAY_NAMES, buildSteps, formatDuration, uid, workoutsForDay, type Session, type Workout } from '../model'
import { store } from '../store'
import { dateLabel, h, icon, fill } from '../ui'
import { checkIn } from './checkin'

export async function startWorkout(workout: Workout) {
  const session: Session = { id: uid('s'), workout: workout.id, workoutName: workout.name, startedAt: Date.now(), endedAt: null, sets: [] }
  await store.saveSession(session)
  await store.setActiveSession(session.id)
  state.sessions.push(session)
  go(`#/play/${session.id}`)
}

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

export function renderToday(root: HTMLElement) {
  const day = new Date().getDay()
  const planned = workoutsForDay(state.workouts, day)
  const others = state.workouts.filter((w) => !planned.includes(w))
  const open = state.sessions.find((s) => s.endedAt == null && s.sets.length)
  const last = [...state.sessions].filter((s) => s.endedAt).sort((a, b) => b.startedAt - a.startedAt)[0]

  fill(root, 
    h('header', { class: 'hero' },
      h('p', { class: 'eyebrow' }, DAY_NAMES[day]),
      h('h1', {}, planned.length ? 'Training day' : 'No workout planned today'),
      last && h('p', { class: 'meta' }, `Last session: ${last.workoutName}, ${dateLabel(last.startedAt)}, ${formatDuration((last.endedAt ?? last.startedAt) - last.startedAt)}`),
    ),
    open && h('article', { class: 'card resume' },
      h('h3', {}, 'Workout in progress'),
      h('p', { class: 'meta' }, `${open.workoutName}: ${open.sets.length} sets logged`),
      h('a', { class: 'btn primary', href: `#/play/${open.id}` }, 'Resume'),
    ),
    ...planned.map((w) => workoutCard(w, true)),
    others.length > 0 && h('h2', { class: 'section' }, planned.length ? 'Other workouts' : 'Your workouts'),
    ...others.map((w) => workoutCard(w, false)),
    state.workouts.length === 0 && h('article', { class: 'card empty' },
      h('h3', {}, 'Build your first workout'),
      h('p', {}, 'Pick exercises from the 680-exercise library and set your sets, reps and rest.'),
      h('a', { class: 'btn primary', href: '#/workouts' }, icon('plus'), 'New workout'),
    ),
  )
}
