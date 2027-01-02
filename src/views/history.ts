import { go, info, state } from '../app'
import { formatDuration, progressByExercise, type Progress, type Session } from '../model'
import { store } from '../store'
import { confirmAction, dateLabel, h, header, fill, icon, swipeRow, toast, type SwipeAction } from '../ui'
import { continueSession, setsLeft } from './play'
import { celebrateNew } from './badges'
import { offersRecovery, roundsText } from './recovery'
import { sessionCalories } from '../calories'
import { latestBodyweight } from '../benchmarks'

/** A small line of the heaviest set per session. Drawn as SVG; colours come from CSS. */
function sparkline(p: Progress) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const w = 96, hgt = 32, pad = 3
  svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`)
  svg.setAttribute('class', 'spark')
  svg.setAttribute('role', 'img')
  const pts = p.points.slice(-12)
  svg.setAttribute('aria-label', `Heaviest set per session: ${pts.map((x) => x.weight).join(', ')}`)
  const lo = Math.min(...pts.map((x) => x.weight)), hi = Math.max(...pts.map((x) => x.weight))
  const X = (i: number) => pts.length === 1 ? w / 2 : pad + (i * (w - 2 * pad)) / (pts.length - 1)
  const Y = (v: number) => hi === lo ? hgt / 2 : hgt - pad - ((v - lo) * (hgt - 2 * pad)) / (hi - lo)
  const line = document.createElementNS(ns, 'polyline')
  line.setAttribute('points', pts.map((x, i) => `${X(i)},${Y(x.weight)}`).join(' '))
  const dot = document.createElementNS(ns, 'circle')
  dot.setAttribute('cx', String(X(pts.length - 1)))
  dot.setAttribute('cy', String(Y(pts.at(-1)!.weight)))
  dot.setAttribute('r', '2.5')
  svg.append(line, dot)
  return svg
}

export function renderHistory(root: HTMLElement) {
  const done = [...state.sessions].filter((s) => s.endedAt).sort((a, b) => b.startedAt - a.startedAt)
  // An open workout (started by accident, say) shows first, so it can be resumed or deleted too.
  const all = [...state.sessions.filter((s) => !s.endedAt), ...done]
  const progress = progressByExercise(done)
  const unit = state.settings.units
  fill(root, 
    header('All sessions', { back: '#/calendar' }),
    done.length === 0 && h('article', { class: 'card empty' }, h('h2', { class: 'card-title' }, 'No workouts logged yet'), h('p', {}, 'Finished workouts show up here, with your progress on each lift.'),
      h('a', { class: 'btn primary', href: '#/choose' }, 'Start a workout')),
    progress.length > 0 && h('h2', { class: 'section' }, 'Progress'),
    progress.length > 0 && h('ul', { class: 'list' }, ...progress.slice(0, 12).map((p) =>
      h('li', {}, h('a', { class: 'list-row', href: `#/exercise/${encodeURIComponent(p.exercise)}` },
        h('span', { class: 'grow' }, h('strong', {}, info(p.exercise).name), h('small', {}, `Best ${p.best} ${unit}, last ${p.points.at(-1)!.weight} ${unit}`)),
        sparkline(p),
      )))),
    all.length > 0 && h('h2', { class: 'section' }, 'Sessions'),
    all.length > 0 && h('p', { class: 'swipe-hint pad' }, 'Swipe a session left to continue or delete it.'),
    all.length > 0 && h('ul', { class: 'list swipe-list' }, ...all.map((s) => {
      const { left } = setsLeft(s)
      const when = s.endedAt ? formatDuration(s.endedAt - s.startedAt) : 'in progress'
      const link = h('a', { class: 'list-row', href: s.endedAt ? `#/session/${s.id}` : `#/play/${s.id}` },
        h('span', { class: 'grow' }, h('strong', {}, s.workoutName), h('small', {}, `${dateLabel(s.startedAt)}, ${s.sets.length} sets, ${when}${left && s.endedAt ? `, ${left} left` : ''}`)))
      const actions: SwipeAction[] = []
      if (!s.endedAt || left > 0) actions.push({ label: s.endedAt ? `Continue ${s.workoutName}` : `Resume ${s.workoutName}`, icon: 'play', kind: 'edit', run: () => void continueSession(s) })
      actions.push({ label: `Delete ${s.workoutName} from ${dateLabel(s.startedAt)}`, icon: 'trash', kind: 'danger', run: () => void removeSession(s, () => renderHistory(root)) })
      return h('li', {}, swipeRow(link, actions))
    })),
  )
}

/** Deletes a session right away, with Undo in the toast. */
export async function removeSession(s: Session, repaint: () => void) {
  await store.deleteSession(s.id)
  state.sessions = state.sessions.filter((x) => x.id !== s.id)
  if (!s.endedAt) await store.setActiveSession(null)
  repaint()
  toast(`Deleted ${s.workoutName}`, { label: 'Undo', run: async () => {
    await store.saveSession(s)
    state.sessions.push(s)
    if (!s.endedAt) await store.setActiveSession(s.id)
    repaint()
  } })
}

export function renderSession(root: HTMLElement, id: string) {
  const s = state.sessions.find((x) => x.id === id)
  if (!s) {
    fill(root, header('Session', { back: '#/history' }), h('p', { class: 'card' }, 'This session no longer exists.'))
    return
  }
  const byExercise = new Map<string, typeof s.sets>()
  for (const set of [...s.sets].sort((a, b) => a.at - b.at)) {
    byExercise.set(set.exercise, [...(byExercise.get(set.exercise) ?? []), set])
  }
  const unitWord = { reps: 'reps', sec: 's', yd: 'yd' } as const
  // Right after finishing, any badge just earned shows here once.
  const badgeSlot = h('div')
  if (s.endedAt) void celebrateNew().then((card) => card && badgeSlot.replaceWith(card))
  fill(root, 
    header(s.workoutName, { back: '#/history' }),
    h('p', { class: 'meta pad' }, `${dateLabel(s.startedAt)}, ${s.endedAt ? formatDuration(s.endedAt - s.startedAt) : 'in progress'}, ${s.sets.length} sets`),
    badgeSlot,
    s.endedAt != null && (() => {
      const cal = sessionCalories(s, latestBodyweight(state.settings.metrics), state.settings.units)
      return h('div', { class: 'card recovery-card' },
        h('p', {}, h('strong', {}, cal ? `≈ ${cal.total} cal` : 'Calories'), h('span', { class: 'meta' }, cal
          ? ` estimate${cal.recovery ? ` · ${cal.recovery} from recovery` : ''}`
          : ' · add your body weight in Settings for an estimate')),
        s.recovery?.length ? h('p', { class: 'meta' }, `Recovery: ${roundsText(s)}`) : null,
        offersRecovery(s) && h('a', { class: 'btn', href: `#/recovery/${s.id}` }, icon('plus'), s.recovery?.length ? 'Edit recovery' : 'Add recovery'))
    })(),
    (() => {
      const { left, total } = setsLeft(s)
      return s.endedAt != null && left > 0 && h('div', { class: 'card continue-card' },
        h('p', {}, h('strong', {}, `${total - left} of ${total} sets done`), h('span', { class: 'meta' }, ` · ${left} left`)),
        h('button', { class: 'btn primary', onclick: () => void continueSession(s) }, icon('play'), 'Continue workout'))
    })(),
    ...[...byExercise].map(([exercise, sets]) => h('article', { class: 'card' },
      h('h3', {}, info(exercise).name),
      h('ol', { class: 'sets' }, ...sets.map((x) => h('li', {},
        `${x.weight != null ? `${x.weight} ${state.settings.units} x ` : ''}${x.amount ?? '?'} ${unitWord[x.unit]}`)))),
    ),
    h('button', { class: 'btn ghost danger wide', onclick: async () => {
      if (!(await confirmAction('Delete session', 'Delete this session and its logged sets? This cannot be undone.', 'Delete'))) return
      await store.deleteSession(s.id)
      state.sessions = state.sessions.filter((x) => x.id !== s.id)
      go('#/history')
    } }, 'Delete session'),
  )
}
