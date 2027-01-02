import './style.css'
import { leave, reload } from './app'
import { store } from './store'
import { h, icon } from './ui'
import { renderCheckin } from './views/checkin'
import { renderChoose, renderProgram, renderWorkoutPreview } from './views/programs'
import { renderExercise } from './views/exercise'
import { renderHistory, renderSession } from './views/history'
import { renderPlay } from './views/play'
import { renderSettings } from './views/settings'
import { renderToday } from './views/today'
import { renderEditor, renderWorkoutView, renderWorkouts } from './views/workouts'
import { renderProjections } from './views/projections'
import { renderRecovery } from './views/recovery'
import { renderCalendar } from './views/calendar'

const view = document.getElementById('view')!
const tabs: [hash: string, label: string, iconName: string][] = [
  ['#/today', 'Today', 'today'],
  ['#/workouts', 'Workouts', 'list'],
  ['#/projections', 'Progress', 'trend'],
  ['#/calendar', 'Calendar', 'calendar'],
  ['#/settings', 'Settings', 'gear'],
]
const nav = h('nav', { class: 'tabs', 'aria-label': 'Main' },
  h('span', { class: 'brand', 'aria-hidden': 'true' }, 'Hoops'),
  ...tabs.map(([hash, label, name]) => h('a', { href: hash, class: 'tab' }, icon(name), h('span', {}, label))))
document.body.append(nav)

async function route() {
  leave()
  document.querySelectorAll('.overlay, .backdrop').forEach((el) => el.remove())
  const [, page = 'today', arg = ''] = (location.hash || '#/today').split('/')
  const id = decodeURIComponent(arg)
  view.replaceChildren()
  view.className = `view page-${page}`
  for (const a of nav.querySelectorAll('a')) {
    const current = a.getAttribute('href') === `#/${page}` || ((page === 'workout' || page === 'edit' || page === 'choose' || page === 'program' || page === 'preview') && a.getAttribute('href') === (page === 'workout' || page === 'edit' ? '#/workouts' : '#/today')) || ((page === 'session' || page === 'recovery' || page === 'history') && a.getAttribute('href') === '#/calendar')
    if (current) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  // Screens with their own sticky action hide the tab bar so nothing covers it.
  nav.hidden = page === 'play' || page === 'recovery' || page === 'checkin' || page === 'program' || page === 'workout' || page === 'edit'
  switch (page) {
    case 'workouts': renderWorkouts(view); break
    case 'workout': renderWorkoutView(view, id); break
    case 'edit': renderEditor(view, id); break
    case 'play': renderPlay(view, id); break
    case 'checkin': renderCheckin(view, id); break
    case 'choose': renderChoose(view); break
    case 'program': renderProgram(view, id); break
    case 'preview': renderWorkoutPreview(view, id); break
    case 'projections': renderProjections(view); break
    case 'recovery': renderRecovery(view, id); break
    case 'calendar': renderCalendar(view); break
    case 'history': renderHistory(view); break
    case 'session': renderSession(view, id); break
    case 'exercise': renderExercise(view, id); break
    case 'settings': renderSettings(view); break
    default: renderToday(view)
  }
  window.scrollTo(0, 0)
  // Move focus to the new page's title so screen readers announce the page change.
  const title = view.querySelector<HTMLElement>('h1')
  if (title && routedOnce) {
    title.setAttribute('tabindex', '-1')
    title.focus({ preventScroll: true })
  }
  routedOnce = true
}
let routedOnce = false

async function start() {
  try {
    // Sample workouts only for demos and tests (?demo): new users start with neutral setups and no workouts.
    await store.seedOnce(new URLSearchParams(location.search).has('demo'))
    await reload()
    const active = await store.activeSession()
    if (active && !location.hash) location.hash = `#/play/${active}`
  } catch {
    view.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Storage is unavailable'),
      h('p', {}, 'This browser is blocking saved data, for example in a private window. Open the app in a normal Safari window.')))
    return
  }
  window.addEventListener('hashchange', route)
  await route()
}

void start()

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('./sw.js'))
}
