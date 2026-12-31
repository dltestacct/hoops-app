/**
 * Choose a workout: your program's next session, the program library (start one with your own length, lift days and
 * game days), and your saved workouts. Every choice goes through the check-in.
 */
import { info, state } from '../app'
import { DAY_NAMES, type Workout } from '../model'
import { PROGRAMS, nextWorkout, planWeeks, programById, programProgress, schedule, sessionWorkout, type Program } from '../programs'
import { store } from '../store'
import { confirmAction, h, header, icon, refill, toast } from '../ui'
import { checkIn } from './checkin'

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const PHASE_CLASS: Record<string, string> = { Base: 'ph-base', Strength: 'ph-strength', Power: 'ph-power', Test: 'ph-test', Maintain: 'ph-strength', Build: 'ph-base', Push: 'ph-strength', 'Get going': 'ph-base' }

export function programCard() {
  const a = state.settings.program
  const p = a && programById(a.id)
  if (!a || !p) return null
  const prog = programProgress(a, state.sessions)
  const next = nextWorkout(a, state.sessions, state.settings.defaultRest)
  return h('article', { class: 'card program-card' },
    h('div', { class: 'row between' },
      h('div', {}, h('p', { class: 'eyebrow' }, 'Your program'), h('h3', {}, p.name)),
      h('span', { class: 'meta' }, prog.complete ? 'Complete ✓' : `Week ${prog.week} of ${planWeeks(p, a.weeks).length}`)),
    h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': prog.total, 'aria-valuenow': prog.done, 'aria-label': 'Program progress' },
      h('span', { style: `width:${Math.round(prog.pct * 100)}%` })),
    h('p', { class: 'meta' }, `${prog.done} of ${prog.total} workouts done`),
    next && h('button', { class: 'btn primary wide', onclick: () => checkIn(next) }, icon('play'), `Start ${next.name.split(' · ').slice(1).join(' · ')}`),
    prog.complete && h('p', { class: 'meta' }, 'You finished it. Log your vertical and check your strength chart, then pick the next program.'),
  )
}

export function renderChoose(root: HTMLElement) {
  const sections = ['Basketball', 'Home', 'General fitness'] as const
  refill(root,
    header('Choose a workout', { back: '#/today' }),
    programCard(),
    h('h2', { class: 'section' }, 'Programs'),
    h('p', { class: 'meta pad' }, 'Multi-week plans. Pick the length and your days; sets, reps and weights adjust as you go.'),
    ...sections.map((sec) => h('section', {},
      h('h3', { class: 'level-head' }, sec),
      ...PROGRAMS.filter((p) => p.section === sec).map((p) => h('a', { class: 'card program-tile', href: `#/program/${p.id}` },
        h('div', { class: 'row between' }, h('strong', {}, p.name), h('span', { class: 'meta' }, `${p.weeks.default} wk · ${p.days.length} days`)),
        h('p', { class: 'meta' }, p.blurb))))),
    h('h2', { class: 'section' }, 'Your workouts'),
    h('ul', { class: 'list' }, ...state.workouts.map((w) => h('li', {}, h('button', { class: 'list-row', onclick: () => checkIn(w) },
      h('span', { class: 'grow' }, h('strong', {}, w.name), h('small', {}, `${w.blocks.length} exercises`)), icon('back'))))),
  )
}

/** One program: what it is, then length, lift days and game days, with a preview of the weeks. */
export function renderProgram(root: HTMLElement, id: string) {
  const p = programById(id)
  if (!p) {
    refill(root, header('Program', { back: '#/choose' }), h('p', {}, 'Program not found.'))
    return
  }
  const program: Program = p
  const current = state.settings.program?.id === p.id ? state.settings.program : null
  let weeks = current?.weeks ?? p.weeks.default
  // Default lift days for 3 days: Sunday, Wednesday, Friday; 2 days: Sunday, Thursday. Tuesday league by default.
  let liftDays = current?.liftDays ?? (p.days.length >= 3 ? [0, 3, 5] : [0, 4])
  let gameDays = current?.gameDays ?? [2]

  const paint = () => {
    const plan = planWeeks(program, weeks)
    const slots = schedule(program, liftDays, gameDays)
    const dayPicker = (label: string, chosen: number[], set: (d: number[]) => void, cls: string) => h('fieldset', { class: 'days' }, h('legend', {}, label),
      ...LETTERS.map((letter, d) => h('button', {
        class: `day ${cls}`, 'aria-pressed': String(chosen.includes(d)), 'aria-label': `${DAY_NAMES[d]} ${label.toLowerCase()}`,
        onclick: () => { set(chosen.includes(d) ? chosen.filter((x) => x !== d) : [...chosen, d].sort()); paint() },
      }, letter)))
    const sample = sessionWorkout({ ...program, days: slots.map((s) => program.days[s.template]) }, weeks, Math.min(plan.length, Math.max(2, Math.ceil(plan.length / 2))), 0, state.settings.defaultRest)
    refill(root,
      header(program.name, { back: '#/choose' }),
      h('p', { class: 'meta' }, program.blurb),
      h('section', { class: 'card' },
        h('div', { class: 'row between' }, h('h3', {}, 'Length'), h('strong', { class: 'big-num small' }, `${weeks} weeks`)),
        h('input', { type: 'range', min: program.weeks.min, max: program.weeks.max, value: weeks, 'aria-label': 'Weeks', class: 'weeks-slider',
          oninput: (e: Event) => { weeks = Number((e.target as HTMLInputElement).value); paint() } }),
        h('div', { class: 'phase-strip', 'aria-label': 'Weeks by phase' },
          ...plan.map((w) => h('span', { class: `ph ${PHASE_CLASS[w.phase] ?? ''}`, title: `Week ${w.week}: ${w.phase}` }, String(w.week)))),
        h('div', { class: 'row phase-legend' }, ...[...new Set(plan.map((w) => w.phase))].map((ph) => h('span', { class: `legend ${PHASE_CLASS[ph] ?? ''}` }, ph))),
        h('p', { class: 'meta' }, weeks <= 4 ? 'Short block: straight to strength and power, then a lighter test week.' : 'Sets build through each phase and ease off in the last week so you can retest fresh.'),
      ),
      h('section', { class: 'card' },
        dayPicker('Lift days', liftDays, (d) => { liftDays = d }, 'lift'),
        dayPicker('Game days', gameDays, (d) => { gameDays = d }, 'game'),
        h('ul', { class: 'week-plan' }, ...slots.map((s) => h('li', {},
          h('strong', {}, DAY_NAMES[s.day]), h('span', {}, program.days[s.template].name),
          program.days[s.template].lower && gameDays.includes((s.day + 1) % 7) && h('small', { class: 'flag' }, 'Heavy legs the day before a game: try another day')))),
        liftDays.length !== program.days.length && h('p', { class: 'meta' }, `Written for ${program.days.length} days a week. With ${liftDays.length}, it rotates through the days.`),
      ),
      h('section', { class: 'card' },
        h('h3', {}, 'A session from the middle'),
        h('p', { class: 'meta' }, sample.name),
        h('ul', { class: 'sample' }, ...sample.blocks.map((b) => b.items[0]).map((it) => h('li', {}, h('span', {}, info(it.exercise).name), h('span', { class: 'meta' }, `${it.sets} x ${it.target}${it.unit === 'sec' ? 's' : it.unit === 'yd' ? ' yd' : ''}`)))),
      ),
      h('div', { class: 'row end sticky' },
        h('button', { class: 'btn primary huge', disabled: liftDays.length === 0, onclick: start }, current ? 'Save changes' : `Start ${program.name}`)),
      current && h('button', { class: 'btn ghost wide danger', onclick: stop }, 'End this program'),
    )
  }

  async function start() {
    const existing = state.settings.program
    if (existing && existing.id !== program.id && !(await confirmAction('Switch programs', `End ${programById(existing.id)?.name} and start ${program.name}? Your logs stay.`, 'Switch'))) return
    state.settings = { ...state.settings, program: { id: program.id, weeks, liftDays, gameDays, startedAt: current?.startedAt ?? Date.now() } }
    await store.saveSettings(state.settings)
    toast(current ? 'Program updated' : `${program.name} started`)
    location.hash = '#/today'
  }
  async function stop() {
    if (!(await confirmAction('End program', `End ${program.name}? Your logs stay.`, 'End program'))) return
    state.settings = { ...state.settings, program: null }
    await store.saveSettings(state.settings)
    location.hash = '#/today'
  }
  paint()
}

/** Program sessions aren't saved workouts: the check-in gets them directly. */
export type { Workout }
