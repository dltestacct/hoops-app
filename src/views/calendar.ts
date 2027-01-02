/**
 * The Calendar tab: a month of workouts done, missed and planned, games and pickup runs. Tap a day for the details:
 * start or move a planned session, log pickup, open what you did. Replaces the History tab (All sessions is linked).
 */
import { state } from '../app'
import { dayKey, monthGrid, plannedSessions, toIcs, type CalendarDay, type Mark } from '../calendar'
import { DAY_NAMES, uid, type Activity } from '../model'
import { doneSessions, programById } from '../programs'
import { store } from '../store'
import { dateLabel, fill, h, header, icon, numberInput, readNumber, refill, sheet, swipeRow, toast, type SwipeAction } from '../ui'
import { checkIn } from './checkin'
import { removeSession } from './history'
import { continueSession, setsLeft } from './play'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MARK_WORDS: Record<Mark, string> = { done: 'worked out', planned: 'planned', missed: 'missed', game: 'game', pickup: 'pickup', recovery: 'recovery' }

let view = { year: new Date().getFullYear(), month: new Date().getMonth(), selected: dayKey(Date.now()) }

export function renderCalendar(root: HTMLElement) {
  root.replaceChildren()
  const s = state.settings
  const a = s.program
  const p = a ? programById(a.id) : undefined
  const grid = monthGrid(view.year, view.month, { program: a, programDef: p, sessions: state.sessions, workouts: state.workouts, activities: s.activities ?? [] })
  const details = h('section', { class: 'cal-details', 'aria-live': 'polite' })
  const repaint = () => renderCalendar(root)
  const shift = (n: number) => {
    const d = new Date(view.year, view.month + n, 1)
    view = { year: d.getFullYear(), month: d.getMonth(), selected: view.selected }
    repaint()
  }

  const cells = grid.days.map((d) => h('button', {
    class: `cal-day ${d.inMonth ? '' : 'out'} ${d.today ? 'today' : ''} ${d.key === view.selected ? 'selected' : ''}`,
    'aria-pressed': String(d.key === view.selected),
    'aria-label': `${DAY_NAMES[new Date(d.date).getDay()]} ${MONTHS[new Date(d.date).getMonth()]} ${new Date(d.date).getDate()}${d.marks.length ? ': ' + d.marks.map((m) => MARK_WORDS[m]).join(', ') : ''}`,
    onclick: () => { view.selected = d.key; repaint() },
  }, h('span', { class: 'cal-num' }, String(new Date(d.date).getDate())),
    h('span', { class: 'cal-marks', 'aria-hidden': 'true' }, ...d.marks.slice(0, 4).map((m) => h('span', { class: `mk mk-${m}` })))))

  const upcoming = a && p ? plannedSessions(a, p, state.sessions).filter((x) => x.date >= new Date().setHours(0, 0, 0, 0) && !doneSessions(a, state.sessions).has(x.key)) : []

  fill(root,
    header('Calendar'),
    h('div', { class: 'cal-head' },
      h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => shift(-1) }, icon('back')),
      h('h2', { class: 'cal-title' }, `${MONTHS[view.month]} ${view.year}`),
      h('button', { class: 'icon-btn flip', 'aria-label': 'Next month', onclick: () => shift(1) }, icon('back'))),
    h('div', { class: 'cal-grid', role: 'group', 'aria-label': `${MONTHS[view.month]} ${view.year}` },
      ...['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => h('span', { class: 'cal-wd', 'aria-hidden': 'true' }, x)), ...cells),
    h('p', { class: 'cal-legend' },
      ...(['done', 'planned', 'missed', 'game', 'pickup', 'recovery'] as Mark[]).map((m) => h('span', {}, h('span', { class: `mk mk-${m}` }), MARK_WORDS[m]))),
    details,
    h('div', { class: 'row cal-foot' },
      h('a', { class: 'btn ghost', href: '#/history' }, icon('list'), 'All sessions'),
      upcoming.length > 0 && h('button', { class: 'btn ghost', onclick: () => {
        const blob = new Blob([toIcs(upcoming)], { type: 'text/calendar' })
        const link = h('a', { href: URL.createObjectURL(blob), download: `${p!.name.toLowerCase().replace(/\s+/g, '-')}-plan.ics` })
        document.body.append(link); link.click(); link.remove()
        toast('Open the file to add it to your calendar')
      } }, icon('plus'), 'Add to Apple Calendar')),
  )
  const day = grid.days.find((d) => d.key === view.selected) ?? grid.days.find((d) => d.today)
  if (day) paintDay(details, day, repaint)
}

function paintDay(box: HTMLElement, d: CalendarDay, repaint: () => void) {
  const s = state.settings
  const a = s.program
  const p = a ? programById(a.id) : undefined
  const date = new Date(d.date)
  const done = a ? doneSessions(a, state.sessions) : new Set<string>()
  const isGameDay = !!a && a.gameDays.includes(date.getDay()) && d.date >= new Date(a.startedAt).setHours(0, 0, 0, 0)
  const empty = !d.sessions.length && !d.planned.length && !d.activities.length && !d.workouts.length && !isGameDay

  const saveActivities = async (list: Activity[]) => {
    state.settings = { ...state.settings, activities: list }
    await store.saveSettings(state.settings)
    repaint()
  }

  refill(box,
    h('h2', { class: 'section' }, `${DAY_NAMES[date.getDay()]}, ${MONTHS[date.getMonth()].slice(0, 3)} ${date.getDate()}`),
    empty && h('p', { class: 'meta pad' }, d.date < new Date().setHours(0, 0, 0, 0) ? 'Rest day.' : 'Nothing planned.'),
    isGameDay && h('p', { class: 'cal-chip game' }, 'Game day'),
    d.sessions.length > 0 && h('ul', { class: 'list swipe-list' }, ...d.sessions.map((x) => {
      const { left } = setsLeft(x)
      const actions: SwipeAction[] = []
      if (left > 0) actions.push({ label: `Continue ${x.workoutName}`, icon: 'play', kind: 'edit', run: () => void continueSession(x) })
      actions.push({ label: `Delete ${x.workoutName} from ${dateLabel(x.startedAt)}`, icon: 'trash', kind: 'danger', run: () => void removeSession(x, repaint) })
      return h('li', {}, swipeRow(h('a', { class: 'list-row', href: `#/session/${x.id}` },
        h('span', { class: 'grow' }, h('strong', {}, x.workoutName), h('small', {}, `${x.sets.length} sets${x.recovery?.length ? ' · recovery' : ''}${left ? ` · ${left} left` : ''}`))), actions))
    })),
    d.planned.length > 0 && a && p && h('ul', { class: 'list' }, ...d.planned.map((x) => {
      const isDone = done.has(x.key)
      const preview = `#/preview/${p.id}~${a.weeks}~${x.week}~${x.day}~${a.liftDays.join('.')}~${a.gameDays.join('.')}`
      return h('li', { class: 'cal-plan' },
        h('a', { class: 'list-row', href: preview }, h('span', { class: 'grow' }, h('strong', {}, x.title.replace(`${p.name}: `, '')),
          h('small', {}, isDone ? 'Done ✓' : d.date < new Date().setHours(0, 0, 0, 0) ? 'Missed: still open in your program' : 'Planned'))),
        !isDone && h('button', { class: 'btn small-btn', onclick: () => moveSession(x.key, x.title, d.date, repaint) }, 'Move'))
    })),
    d.workouts.length > 0 && h('ul', { class: 'list' }, ...d.workouts.map((w) => h('li', { class: 'cal-plan' },
      h('a', { class: 'list-row', href: `#/workout/${w.id}` }, h('span', { class: 'grow' }, h('strong', {}, w.name), h('small', {}, 'Planned'))),
      h('button', { class: 'btn small-btn', onclick: () => checkIn(w) }, 'Start')))),
    d.activities.length > 0 && h('ul', { class: 'list' }, ...d.activities.map((x) => h('li', { class: 'cal-plan' },
      h('span', { class: 'list-row static' }, h('span', { class: 'grow' }, h('strong', {}, x.kind === 'pickup' ? 'Pickup' : 'Game'), h('small', {}, x.minutes ? `${x.minutes} min` : 'Logged'))),
      h('button', { class: 'btn small-btn', 'aria-label': `Remove ${x.kind}`, onclick: () => {
        const before = s.activities ?? []
        void saveActivities(before.filter((y) => y.id !== x.id))
        toast('Removed', { label: 'Undo', run: () => void saveActivities(before) })
      } }, 'Remove')))),
    h('button', { class: 'btn wide', onclick: () => logBasketball(d.date, saveActivities) }, icon('plus'), 'Log pickup or a game'),
  )
}

async function moveSession(key: string, title: string, from: number, repaint: () => void) {
  const a = state.settings.program
  if (!a) return
  const input = h('input', { type: 'date', value: dayKey(from), 'aria-label': 'New day', class: 'date-input' })
  const answer = await sheet(`Move ${title.split('· ').pop()}`, [
    h('p', { class: 'meta' }, 'Pick the day it moves to. The rest of your plan stays put.'),
    h('label', { class: 'field' }, h('span', {}, 'New day'), input),
  ], [{ label: 'Move it', value: 'move', kind: 'primary' }])
  if (answer !== 'move' || !input.value) return
  const [y, m, d] = input.value.split('-').map(Number)
  const to = new Date(y, m - 1, d).getTime()
  state.settings = { ...state.settings, program: { ...a, moves: { ...(a.moves ?? {}), [key]: to } } }
  await store.saveSettings(state.settings)
  view.selected = dayKey(to)
  view.year = y; view.month = m - 1
  toast(`Moved to ${DAY_NAMES[new Date(to).getDay()]}`)
  repaint()
}

async function logBasketball(date: number, save: (list: Activity[]) => Promise<void>) {
  let kind: Activity['kind'] = 'pickup'
  const minutes = numberInput({ placeholder: '90', 'aria-label': 'Minutes (optional)' })
  const chips = (['pickup', 'game'] as const).map((k) => h('button', { class: 'chip choice', 'aria-pressed': String(k === kind), onclick: () => {
    kind = k
    chips.forEach((c, i) => c.setAttribute('aria-pressed', String((['pickup', 'game'] as const)[i] === kind)))
  } }, k === 'pickup' ? 'Pickup' : 'Game'))
  const answer = await sheet('Log basketball', [
    h('fieldset', { class: 'choice-row' }, h('legend', {}, 'What was it?'), ...chips),
    h('label', { class: 'field' }, h('span', {}, 'Minutes (optional)'), minutes),
  ], [{ label: 'Log it', value: 'log', kind: 'primary' }], { focusField: false })
  if (answer !== 'log') return
  const d = new Date(date); d.setHours(19, 0, 0, 0)
  const m = readNumber(minutes)
  await save([...(state.settings.activities ?? []), { id: uid('a'), kind, at: d.getTime(), minutes: m && m > 0 && m < 600 ? Math.round(m) : undefined }])
  toast(kind === 'pickup' ? 'Pickup logged' : 'Game logged')
}
