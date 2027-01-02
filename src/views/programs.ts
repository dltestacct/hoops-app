/**
 * Choose a workout: your program's next session, the program library (start one with your own length, lift days and
 * game days), and your saved workouts. Every choice goes through the check-in.
 */
import { info, state } from '../app'
import { DAY_NAMES, type Workout } from '../model'
import { PROGRAMS, SEASONS, TEST_ABOUT, doneSessions, isCooldown, nextWorkout, planWeeks, programById, programProgress, schedule, sessionSummary, type Program } from '../programs'
import { estimateMinutes, gearList } from '../checkin'
import { libraryExercise } from '../catalog'
import { LEVEL_NAMES, levelOf } from '../library'
import { formatTarget } from '../model'
import { workoutList } from './workouts'
import { store } from '../store'
import { confirmAction, dateLabel, h, header, icon, refill, toast } from '../ui'
import { continueSession, setsLeft } from './play'
import { checkIn } from './checkin'

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
/** Monday first, matching the week bars on Home. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]
const PHASE_CLASS: Record<string, string> = { Base: 'ph-base', Strength: 'ph-strength', Power: 'ph-power', Test: 'ph-test', Maintain: 'ph-strength', Build: 'ph-base', Push: 'ph-strength', 'Get going': 'ph-base' }

export function programCard() {
  const a = state.settings.program
  const p = a && programById(a.id)
  if (!a || !p) return null
  const prog = programProgress(a, state.sessions)
  const next = nextWorkout(a, state.sessions, state.settings.defaultRest)
  return h('article', { class: 'card program-card' },
    h('div', { class: 'row between' },
      h('h2', { class: 'card-title' }, p.name),
      h('span', { class: 'meta' }, prog.complete ? 'Complete ✓' : `Week ${prog.week} of ${planWeeks(p, a.weeks).length}`)),
    h('div', { class: 'pbar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': prog.total, 'aria-valuenow': prog.done, 'aria-label': 'Program progress' },
      h('span', { style: `width:${Math.round(prog.pct * 100)}%` })),
    h('p', { class: 'meta' }, `${prog.done} of ${prog.total} workouts done`),
    next && h('button', { class: 'btn primary wide', onclick: () => checkIn(next) }, icon('play'), `Start ${next.name.split(' · ').slice(1).join(' · ')}`),
    prog.complete && h('p', { class: 'meta' }, 'You finished it. Log your vertical and check your strength chart, then pick the next program.'),
  )
}

export function renderChoose(root: HTMLElement) {
  const sections = SEASONS
  refill(root,
    header('Choose a workout', { back: '#/today' }),
    programCard(),
    h('h2', { class: 'section' }, 'Programs'),
    h('p', { class: 'meta pad' }, 'Multi-week plans. Pick the length and your days; sets, reps and weights adjust as you go.'),
    ...sections.map((sec) => h('section', {},
      h('h3', { class: 'level-head' }, sec),
      ...PROGRAMS.filter((p) => p.season === sec).map((p) => h('a', { class: 'card program-tile', href: `#/program/${p.id}` },
        still(p.days[0].cover, 'tile-still'),
        h('span', { class: 'tile-text' },
          h('span', { class: 'row between' }, h('strong', {}, p.name), h('span', { class: 'meta' }, `${p.weeks.default} wk · ${p.days.length} days`)),
          h('span', { class: 'meta' }, p.blurb)))))),
    h('h2', { class: 'section' }, 'Your workouts'),
    state.workouts.length ? workoutList(state.workouts) : h('p', { class: 'meta pad' }, 'Workouts you build show up here.'),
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
  // Spread out by default: Monday, Wednesday, Friday for 3 days; Monday, Thursday for 2. No game days until you add them.
  let liftDays = current?.liftDays ?? (p.days.length >= 3 ? [1, 3, 5] : [1, 4])
  let gameDays = current?.gameDays ?? []
  const plays = state.settings.plays

  const paint = () => {
    const plan = planWeeks(program, weeks)
    const slots = schedule(program, liftDays, gameDays)
    // A day is a lift day or a game day, never both: choosing one clears the other.
    const dayPicker = (label: string, kind: 'lift' | 'game') => h('fieldset', { class: 'days' }, h('legend', {}, label),
      ...WEEK_ORDER.map((d) => {
        const chosen = kind === 'lift' ? liftDays : gameDays
        return h('button', {
          class: `day ${kind}`, 'aria-pressed': String(chosen.includes(d)), 'aria-label': `${DAY_NAMES[d]} ${label.toLowerCase()}`,
          onclick: () => {
            const on = !chosen.includes(d)
            if (kind === 'lift') {
              liftDays = on ? [...liftDays, d].sort() : liftDays.filter((x) => x !== d)
              if (on && gameDays.includes(d)) { gameDays = gameDays.filter((x) => x !== d); toast(`${DAY_NAMES[d]} is a lift day now, not a game day`) }
            } else {
              gameDays = on ? [...gameDays, d].sort() : gameDays.filter((x) => x !== d)
              if (on && liftDays.includes(d)) { liftDays = liftDays.filter((x) => x !== d); toast(`${DAY_NAMES[d]} is a game day now, not a lift day`) }
            }
            paint()
          },
        }, LETTERS[d])
      }))
    refill(root,
      header(program.name, { back: '#/choose' }),
      h('p', { class: 'meta' }, program.blurb),
      h('section', { class: 'card' },
        h('div', { class: 'row between' }, h('h2', { class: 'card-title' }, 'Length'), h('strong', { class: 'big-num small' }, `${weeks} weeks`)),
        h('input', { type: 'range', min: program.weeks.min, max: program.weeks.max, value: weeks, 'aria-label': 'Weeks', class: 'weeks-slider',
          oninput: (e: Event) => { weeks = Number((e.target as HTMLInputElement).value); paint() } }),
        h('div', { class: 'phase-strip', 'aria-label': 'Weeks by phase' },
          ...plan.map((w) => h('span', { class: `ph ${PHASE_CLASS[w.phase] ?? ''}`, title: `Week ${w.week}: ${w.phase}` }, String(w.week)))),
        h('div', { class: 'row phase-legend' }, ...[...new Set(plan.map((w) => w.phase))].map((ph) => h('span', { class: `legend ${PHASE_CLASS[ph] ?? ''}` }, ph))),
        h('p', { class: 'meta' }, weeks <= 4 ? 'Short block: straight to strength and power, then a lighter test week.' : 'Sets build through each phase and ease off in the last week so you can retest fresh.'),
      ),
      h('section', { class: 'card' },
        h('h2', { class: 'card-title' }, 'Your days'),
        dayPicker('Lift days', 'lift'),
        plays && dayPicker('Game days', 'game'),
        h('ul', { class: 'week-plan' }, ...slots.map((s) => h('li', {},
          h('strong', {}, DAY_NAMES[s.day]), h('span', {}, program.days[s.template].name),
          program.days[s.template].lower && gameDays.includes((s.day + 1) % 7) && h('small', { class: 'flag' }, 'Heavy legs the day before a game: try another day')))),
        liftDays.length !== program.days.length && h('p', { class: 'meta' }, `Written for ${program.days.length} days a week. With ${liftDays.length}, it rotates through the days.`),
      ),
      workoutsByWeek(program, weeks, liftDays, gameDays, current ? programProgress(current, state.sessions).week : 1),
      h('div', { class: 'sticky' },
        liftDays.length === 0 && h('p', { class: 'meta center' }, 'Pick at least one lift day to start.'),
        h('button', { class: 'btn primary huge wide', disabled: liftDays.length === 0, onclick: start }, current ? 'Save changes' : `Start ${program.name}`)),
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

/** Difficulty as one to three dots plus the word. */
export function difficulty(level: 1 | 2 | 3) {
  return h('span', { class: `lvl lvl-${level}` }, LEVEL_NAMES[level])
}

/** A still of the exercise, made ahead of time (see tools/thumbs). */
export function still(exercise: string, cls = 'thumb') {
  if (!libraryExercise(exercise)) return h('span', { class: `${cls} no-still`, 'aria-hidden': 'true' })
  const img = h('img', { class: cls, src: `./thumbs/${exercise}.webp`, alt: '', loading: 'lazy', decoding: 'async' })
  img.addEventListener('error', () => img.replaceWith(h('span', { class: `${cls} no-still`, 'aria-hidden': 'true' })))
  return img
}

/**
 * Every week of the program as a row you open, each listing its workouts with a picture, a line on what it is,
 * difficulty, time and the day it falls on. The week you're on opens first. Tap a workout for its preview.
 */
function workoutsByWeek(p: Program, weeks: number, liftDays: number[], gameDays: number[], openWeek: number) {
  const plan = planWeeks(p, weeks)
  const perWeek = Math.max(1, liftDays.length || p.days.length)
  const active = state.settings.program?.id === p.id ? state.settings.program : null
  const done = active ? doneSessions(active, state.sessions) : new Set<string>()
  return h('section', { class: 'card program-weeks' },
    h('h2', { class: 'card-title' }, 'Workouts'),
    h('p', { class: 'meta' }, `${plan.length} weeks, ${perWeek} a week. Tap a week to see its workouts.`),
    ...plan.map((wk) => {
      const sessions = Array.from({ length: perWeek }, (_, d) => ({ d, ...sessionSummary(p, weeks, wk.week, d, liftDays, gameDays, state.settings.defaultRest) }))
      const about = wk.test ? TEST_ABOUT : p.phases.find((ph) => ph.name === wk.phase)?.about ?? ''
      const weekDone = sessions.every((x) => done.has(`w${wk.week}d${x.d}`))
      return h('details', { class: 'week', open: wk.week === openWeek },
        h('summary', {},
          h('span', { class: 'week-name' }, `Week ${wk.week}`, weekDone && h('span', { class: 'week-done' }, ' ✓')),
          h('span', { class: 'week-about' }, `${wk.phase} · ${about}`)),
        h('ul', { class: 'session-list' }, ...sessions.map((x) => h('li', {},
          h('a', { class: 'session-row', href: `#/preview/${p.id}~${weeks}~${wk.week}~${x.d}~${liftDays.join('.')}~${gameDays.join('.')}` },
            still(x.template.cover),
            h('span', { class: 'grow' },
              h('small', { class: 'session-day' }, x.weekday != null ? DAY_NAMES[x.weekday] : `Day ${x.d + 1}`, done.has(`w${wk.week}d${x.d}`) && ' · done ✓'),
              h('strong', {}, x.template.name),
              h('small', {}, x.template.blurb),
              h('span', { class: 'session-meta' }, difficulty(x.level), h('span', { class: 'meta' }, `~${estimateMinutes(x.workout)} min`))),
            icon('back'))))),
      )
    }),
  )
}

/** One workout of a program: picture, what it is, difficulty, time, equipment and every exercise with its sets. */
export function renderWorkoutPreview(root: HTMLElement, arg: string) {
  const [id, weeksS, weekS, dayS, liftS = '', gameS = ''] = arg.split('~')
  const p = programById(id)
  if (!p) {
    refill(root, header('Workout', { back: '#/choose' }), h('p', { class: 'card' }, 'Workout not found.'))
    return
  }
  const nums = (x: string) => x.split('.').filter(Boolean).map(Number)
  const weeks = Number(weeksS), week = Number(weekS), day = Number(dayS)
  const x = sessionSummary(p, weeks, week, day, nums(liftS), nums(gameS), state.settings.defaultRest)
  const plan = planWeeks(p, weeks)[week - 1]
  const gear = gearList(x.workout).map((g) => g.label)
  const items = x.workout.blocks.flatMap((b) => b.items)
  const warmCount = x.template.warmup.length
  refill(root,
    header(x.template.name, { back: `#/program/${p.id}` }),
    h('div', { class: 'preview-cover' }, still(x.template.cover, 'cover-still')),
    h('p', { class: 'preview-blurb' }, x.template.blurb),
    h('div', { class: 'preview-facts' },
      difficulty(x.level),
      h('span', { class: 'meta' }, `~${estimateMinutes(x.workout)} min`),
      h('span', { class: 'meta' }, `${p.name} · Week ${week} · ${plan?.phase ?? ''}`)),
    h('p', { class: 'meta' }, gear.length ? `Equipment: ${gear.join(', ')}` : 'No equipment needed'),
    h('h2', { class: 'section' }, 'Warm-up'),
    h('ul', { class: 'list ex-list' }, ...items.slice(0, warmCount).map(exRow)),
    h('h2', { class: 'section' }, 'Workout'),
    h('ul', { class: 'list ex-list' }, ...items.slice(warmCount).filter((i) => !isCooldown(i)).map(exRow)),
    items.some(isCooldown) && h('h2', { class: 'section' }, 'Cool-down'),
    items.some(isCooldown) && h('p', { class: 'meta pad' }, 'Easy 30-second holds for what this workout hit hardest.'),
    items.some(isCooldown) && h('ul', { class: 'list ex-list' }, ...items.filter(isCooldown).map(exRow)),
    (() => {
      const a = state.settings.program
      const past = a?.id === p.id ? state.sessions.filter((x) => x.workout === `prog:${p.id}:w${week}d${day}` && x.startedAt >= a.startedAt).sort((m, n) => n.startedAt - m.startedAt)[0] : undefined
      if (!past) return null
      const { left, total } = setsLeft(past)
      return h('div', { class: 'card continue-card' },
        h('p', {}, h('strong', {}, past.endedAt == null ? 'In progress' : left ? `${total - left} of ${total} sets done` : 'Done ✓'), h('span', { class: 'meta' }, ` · ${dateLabel(past.startedAt)}`)),
        h('div', { class: 'row' },
          (past.endedAt == null || left > 0) && h('button', { class: 'btn primary', onclick: () => void continueSession(past) }, icon('play'), past.endedAt == null ? 'Resume' : 'Continue workout'),
          h('a', { class: 'btn ghost', href: `#/session/${past.id}` }, 'See what you logged')))
    })(),
    h('p', { class: 'meta pad-top' }, state.settings.program?.id === p.id
      ? 'Sessions run in order from Home, with the check-in first.'
      : `Start ${p.name} to do this workout in its place in the plan.`),
  )
  function exRow(it: (typeof items)[number]) {
    return h('li', {}, h('div', { class: 'list-row ex-row' },
      still(it.exercise),
      h('span', { class: 'grow' }, h('strong', {}, info(it.exercise).name), levelOf(it.exercise) && difficulty(levelOf(it.exercise)!)),
      h('span', { class: 'ex-rx' }, formatTarget(it))))
  }
}
