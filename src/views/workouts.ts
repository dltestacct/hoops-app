import { go, info, onLeave, reload, state } from '../app'
import { estimateMinutes, gearList } from '../checkin'
import { byNextDay, coverExercise, daysUntil, workoutLevel } from '../library'
import {
  DAY_NAMES, blockLabels, buildSteps, joinWithAbove, moveTo, splitItem, stepTarget, uid,
  type Block, type Item, type Unit, type Workout,
} from '../model'
import { store } from '../store'
import { fill, h, header, icon, refill, sheet, swipeRow, toast } from '../ui'
import { pickExercises } from './browse'
import { checkIn } from './checkin'
import { WEEK_ORDER, difficulty, still } from './programs'

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const UNIT_NAMES: Record<Unit, string> = { reps: 'Reps', sec: 'Seconds', yd: 'Yards' }
const REST_CHOICES = [0, 30, 60, 90, 120, 180]
const restLabel = (s: number) => s === 0 ? 'None' : s < 120 || s % 60 ? `${s}s` : `${s / 60} min`

/** "Today", "Tomorrow", "Thu", or nothing for a workout with no planned day. */
function nextDayLabel(w: Workout): string {
  const today = new Date().getDay()
  const n = daysUntil(w.days, today)
  if (n === Infinity) return ''
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  return DAY_NAMES[(today + n) % 7].slice(0, 3)
}

const countExercises = (w: Workout) => w.blocks.reduce((n, b) => n + b.items.length, 0)
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Time, difficulty and size in one line: the same three facts on the card, the preview and the editor. */
function facts(w: Workout) {
  const level = workoutLevel(w)
  return h('span', { class: 'session-meta' },
    level && difficulty(level),
    h('span', { class: 'meta' }, `~${estimateMinutes(w)} min`),
    h('span', { class: 'meta' }, plural(countExercises(w), 'exercise')))
}

function gearLine(w: Workout): string {
  const gear = gearList(w).map((g) => g.label)
  return gear.length ? gear.join(', ') : 'No equipment'
}

/** A saved workout as a picture card. The card opens its preview; the round button starts it. */
export function workoutCard(w: Workout) {
  const cover = coverExercise(w)
  const next = nextDayLabel(w)
  const startable = buildSteps(w).length > 0
  const card = h('div', { class: 'wk-card' },
    h('a', { class: 'wk-main', href: `#/workout/${w.id}` },
      cover ? still(cover, 'wk-still') : h('span', { class: 'wk-still no-still', 'aria-hidden': 'true' }),
      h('span', { class: 'grow' },
        next && h('small', { class: 'session-day' }, next),
        h('strong', {}, w.name),
        facts(w),
        h('small', {}, countExercises(w) ? gearLine(w) : 'No exercises yet'))),
    startable && h('button', { class: 'wk-start', 'aria-label': `Start ${w.name}`, onclick: () => checkIn(w) }, icon('play')),
  )
  return h('li', {}, swipeRow(card, [
    { label: `Edit ${w.name}`, icon: 'pencil', kind: 'edit', run: () => go(`#/edit/${w.id}`) },
    { label: `Delete ${w.name}`, icon: 'trash', kind: 'danger', run: () => void removeWorkout(w) },
  ]))
}

/** Deletes a workout right away, with Undo in the toast. Logged sessions stay in History. */
async function removeWorkout(w: Workout) {
  const repaint = () => go(location.hash || '#/workouts')
  await store.deleteWorkout(w.id)
  await reload()
  repaint()
  toast(`Deleted ${w.name}`, { label: 'Undo', run: async () => { await store.saveWorkout(w); await reload(); repaint() } })
}

export function workoutList(workouts: Workout[]) {
  return h('ul', { class: 'wk-list' }, ...byNextDay(workouts, new Date().getDay()).map(workoutCard))
}

async function createWorkout() {
  const w: Workout = { id: uid('w'), name: 'New workout', days: [], blocks: [], updatedAt: Date.now() }
  await store.saveWorkout(w)
  await reload()
  go(`#/edit/${w.id}`)
}

export function renderWorkouts(root: HTMLElement) {
  fill(root,
    header('Workouts'),
    state.workouts.length === 0
      ? h('article', { class: 'card empty' },
        h('h2', { class: 'card-title' }, 'No workouts yet'),
        h('p', { class: 'meta' }, 'Build your own from the exercise library, or start from a program.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: createWorkout }, icon('plus'), 'New workout'),
          h('a', { class: 'btn ghost', href: '#/choose' }, 'Browse programs')))
      : workoutList(state.workouts),
    state.workouts.length > 0 && h('button', { class: 'btn wide', onclick: createWorkout }, icon('plus'), 'New workout'),
  )
}

/** "3 × 8 reps", "2 × 30s", "3 × 20 yd each side". */
function rxText(it: Item): string {
  const unit = it.unit === 'sec' ? 's' : it.unit === 'yd' ? ' yd' : ' reps'
  return `${it.sets} × ${it.target}${unit}${it.perSide ? ' each side' : ''}`
}

/** Every exercise as one line: number (1, 2, 3A), picture, name and its sets, reps and rest. */
function exerciseLines(w: Workout, onTap?: (b: number, i: number) => void) {
  const labels = blockLabels(w.blocks)
  return h('ol', { class: 'ex-lines' }, ...w.blocks.map((block, b) => {
    const rows = block.items.map((it, i) => {
      const ex = info(it.exercise)
      const last = i === block.items.length - 1
      const rx = rxText(it)
      const rest = last ? `rest ${restLabel(it.rest)}` : 'then straight on'
      const inner = [
        h('span', { class: 'ex-num' }, labels[b][i]),
        still(it.exercise),
        h('span', { class: 'grow' }, h('strong', {}, ex.name), h('small', {}, `${rx} · ${rest}`), it.note && h('small', { class: 'ex-note' }, it.note)),
      ]
      return onTap
        ? h('li', {}, h('button', { class: 'ex-line', 'aria-label': `${labels[b][i]}. ${ex.name}, ${rx}, ${rest}. Edit`, onclick: () => onTap(b, i) }, ...inner, icon('pencil')))
        : h('li', {}, h('div', { class: 'ex-line' }, ...inner))
    })
    return block.items.length > 1
      ? h('li', { class: 'ex-pair' }, h('span', { class: 'pair-label' }, 'Back to back'), h('ol', {}, ...rows))
      : rows[0]
  }))
}

/** A saved workout before you start or edit it: picture, facts, equipment and the exercises. */
export function renderWorkoutView(root: HTMLElement, id: string) {
  const w = state.workouts.find((x) => x.id === id)
  if (!w) {
    fill(root, header('Workout', { back: '#/workouts' }), h('p', { class: 'card' }, 'This workout no longer exists.'))
    return
  }
  const cover = coverExercise(w)
  const startable = buildSteps(w).length > 0
  fill(root,
    header(w.name, { back: '#/workouts' }),
    cover && h('div', { class: 'preview-cover' }, still(cover, 'cover-still')),
    w.note && h('p', { class: 'preview-blurb' }, w.note),
    h('div', { class: 'preview-facts' }, facts(w)),
    h('p', { class: 'meta' }, w.days.length ? `Planned: ${WEEK_ORDER.filter((d) => w.days.includes(d)).map((d) => DAY_NAMES[d]).join(', ')}` : 'No planned days'),
    countExercises(w) > 0 && h('p', { class: 'meta' }, `Equipment: ${gearLine(w)}`),
    h('h2', { class: 'section' }, 'Exercises'),
    countExercises(w) ? exerciseLines(w) : h('p', { class: 'card empty' }, 'No exercises yet. Tap Edit to add some.'),
    h('div', { class: 'sticky two-up' },
      h('a', { class: 'btn ghost', href: `#/edit/${w.id}` }, icon('pencil'), 'Edit'),
      h('button', { class: 'btn primary', disabled: !startable, onclick: () => checkIn(w) }, icon('play'), 'Start workout')),
  )
}

export function renderEditor(root: HTMLElement, id: string) {
  const found = state.workouts.find((w) => w.id === id)
  if (!found) {
    fill(root, header('Workout', { back: '#/workouts' }), h('p', { class: 'card' }, 'This workout no longer exists.'))
    return
  }
  let draft: Workout = structuredClone(found)
  // Only an untouched "New workout" is dropped on the way out; anything named or planned stays.
  onLeave(() => {
    const untouched = draft.blocks.length === 0 && draft.name === 'New workout' && !draft.note && draft.days.length === 0
    if (untouched && state.workouts.some((w) => w.id === draft.id)) {
      void store.deleteWorkout(draft.id)
      state.workouts = state.workouts.filter((w) => w.id !== draft.id)
    }
  })
  const status = h('span', { class: 'save-status', role: 'status', 'aria-live': 'polite' }, 'Changes save as you go')
  const title = h('h1', {}, draft.name)

  const save = async (next: Workout, redraw = true) => {
    draft = { ...next, updatedAt: Date.now() }
    try {
      await store.saveWorkout(draft)
      const i = state.workouts.findIndex((w) => w.id === draft.id)
      state.workouts[i] = draft
      status.textContent = 'Saved'
    } catch {
      status.textContent = "Couldn't save. Try again."
      toast("Couldn't save that change. Try again.")
    }
    title.textContent = draft.name
    if (redraw) drawExercises()
  }
  const setBlocks = (blocks: Block[]) => save({ ...draft, blocks })

  async function editItem(b: number, i: number) {
    const block = draft.blocks[b]
    const it: Item = { ...block.items[i] }
    const ex = info(it.exercise)
    const inPair = block.items.length > 1
    const last = i === block.items.length - 1
    let paired = inPair && i > 0
    let position = b

    const stepper = (label: string, get: () => string, set: (v: string) => void, step: () => number) => {
      const out = h('input', { class: 'stepper-value', value: get(), 'aria-label': `${label} for ${ex.name}`, inputmode: 'numeric', autocomplete: 'off' })
      out.addEventListener('change', () => { set(out.value.trim() || get()); out.value = get() })
      const bump = (dir: 1 | -1) => { set(stepTarget(get(), dir * step())); out.value = get() }
      return h('div', { class: 'stepper' },
        h('span', { class: 'stepper-label' }, label),
        h('button', { class: 'step-btn', 'aria-label': `Less ${label.toLowerCase()}`, onclick: () => bump(-1) }, '−'),
        out,
        h('button', { class: 'step-btn', 'aria-label': `More ${label.toLowerCase()}`, onclick: () => bump(1) }, '+'))
    }
    const targetStep = () => it.unit === 'reps' ? 1 : 5
    const sets = stepper('Sets', () => String(it.sets), (v) => { it.sets = Math.max(1, Math.min(10, Math.round(Number(v) || it.sets))) }, () => 1)
    const targetLabel = () => it.unit === 'reps' ? 'Reps' : it.unit === 'sec' ? 'Seconds' : 'Yards'
    const target = stepper(targetLabel(), () => it.target, (v) => { it.target = v }, targetStep)

    const choiceRow = <T,>(legend: string, options: T[], label: (x: T) => string, get: () => T, set: (x: T) => void) => {
      const buttons = options.map((x) => h('button', { class: 'chip choice', 'aria-pressed': String(get() === x), onclick: () => {
        set(x)
        buttons.forEach((btn, n) => btn.setAttribute('aria-pressed', String(options[n] === get())))
      } }, label(x)))
      return h('fieldset', { class: 'choice-row' }, h('legend', {}, legend), ...buttons)
    }
    const units = choiceRow('Measured in', ['reps', 'sec', 'yd'] as Unit[], (u) => UNIT_NAMES[u], () => it.unit, (u) => {
      it.unit = u
      target.querySelector('.stepper-label')!.textContent = targetLabel()
    })
    const rests = [...new Set([...REST_CHOICES, it.rest])].sort((a, b) => a - b)
    const rest = choiceRow(inPair && !last ? 'Rest before the next exercise' : 'Rest after each set', rests, restLabel, () => it.rest, (s) => { it.rest = s })
    const side = h('button', { class: 'chip choice toggle', 'aria-pressed': String(it.perSide), onclick: () => {
      it.perSide = !it.perSide
      side.setAttribute('aria-pressed', String(it.perSide))
    } }, 'Each side')
    const note = h('input', { value: it.note ?? '', placeholder: 'Cue or weight to remember', 'aria-label': `Note for ${ex.name}`, autocomplete: 'off' })

    const pairToggle = (b > 0 || (inPair && i > 0)) && h('button', { class: 'chip choice toggle', 'aria-pressed': String(paired), onclick: (e: Event) => {
      paired = !paired
      ;(e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(paired))
    } }, 'Back to back with the one above')
    const where = !inPair && draft.blocks.length > 1 && h('label', { class: 'field' }, h('span', {}, 'Position'),
      (() => {
        const sel = h('select', { 'aria-label': `Position of ${ex.name}` }, ...draft.blocks.map((_, n) => h('option', { value: String(n), selected: n === b }, `${n + 1} of ${draft.blocks.length}`)))
        sel.addEventListener('change', () => { position = Number(sel.value) })
        return sel
      })())

    const answer = await sheet(ex.name, [
      h('div', { class: 'stepper-pair' }, sets, target),
      units,
      side,
      rest,
      h('label', { class: 'field' }, h('span', {}, 'Note'), note),
      pairToggle, where,
    ], [{ label: 'Remove', value: 'remove', kind: 'danger' }, { label: 'Done', value: 'done', kind: 'primary' }], { focusField: false })

    if (answer === 'remove') {
      const before = draft.blocks
      await setBlocks(draft.blocks.map((bl, bi) => bi !== b ? bl : { ...bl, items: bl.items.filter((_, ii) => ii !== i) }).filter((bl) => bl.items.length))
      toast(`Removed ${ex.name}`, { label: 'Undo', run: () => void setBlocks(before) })
      return
    }
    if (answer !== 'done') return
    it.note = note.value.trim() || undefined
    let blocks = draft.blocks.map((bl, bi) => bi !== b ? bl : { ...bl, items: bl.items.map((x, ii) => ii === i ? it : x) })
    const wasPaired = inPair && i > 0
    if (paired && !wasPaired) blocks = joinWithAbove(blocks, b)
    else if (!paired && wasPaired) blocks = splitItem(blocks, b, i)
    else if (position !== b) blocks = moveTo(blocks, b, position)
    await setBlocks(blocks)
  }

  const exercisesBox = h('div', { class: 'ex-box' })
  const summary = h('div', { class: 'preview-facts' })
  const start = h('button', { class: 'btn primary', onclick: () => checkIn(draft) }, icon('play'), 'Start workout')
  const startHint = h('p', { class: 'hint' }, 'Add an exercise to start.')

  function drawExercises() {
    refill(summary, facts(draft))
    refill(exercisesBox,
      draft.blocks.length === 0
        ? h('p', { class: 'hint' }, 'No exercises yet. Add a few; tap one afterwards to set sets, reps and rest, or pair it with the one above.')
        : exerciseLines(draft, (b, i) => void editItem(b, i)),
      draft.blocks.length > 0 && h('p', { class: 'meta' }, 'Tap an exercise to change it, move it, or pair it back to back.'),
    )
    const startable = buildSteps(draft).length > 0
    start.toggleAttribute('disabled', !startable)
    startHint.hidden = startable
  }

  const name = h('input', { value: draft.name, 'aria-label': 'Workout name', autocomplete: 'off' })
  name.addEventListener('change', () => save({ ...draft, name: name.value.trim() || 'Untitled workout' }, false))
  const notes = h('textarea', { rows: 2, class: 'autogrow', placeholder: 'What this workout is for (optional)', 'aria-label': 'Workout notes' }, draft.note ?? '')
  const grow = () => { notes.style.height = 'auto'; notes.style.height = `${notes.scrollHeight}px` }
  notes.addEventListener('input', grow)
  notes.addEventListener('change', () => save({ ...draft, note: notes.value.trim() || undefined }, false))
  const dayButtons = WEEK_ORDER.map((d) => {
    const btn = h('button', { class: 'day', 'aria-pressed': String(draft.days.includes(d)), 'aria-label': DAY_NAMES[d], onclick: () => {
      const days = draft.days.includes(d) ? draft.days.filter((x) => x !== d) : [...draft.days, d].sort()
      btn.setAttribute('aria-pressed', String(days.includes(d)))
      void save({ ...draft, days }, false)
    } }, DAY_LETTERS[d])
    return btn
  })

  fill(root,
    h('header', { class: 'top' }, h('a', { class: 'icon-btn', href: `#/workout/${draft.id}`, 'aria-label': 'Back' }, icon('back')), title, h('span', { class: 'icon-btn spacer' })),
    h('div', { class: 'editor' },
      summary,
      status,
      h('h2', { class: 'section' }, 'Exercises'),
      exercisesBox,
      h('button', { class: 'btn wide', onclick: () => pickExercises((items) => {
        void setBlocks([...draft.blocks, ...items.map((it) => ({ id: uid('b'), items: [{ ...it, id: uid('i') }] }))])
        toast(items.length === 1 ? `Added ${info(items[0].exercise).name}` : `Added ${items.length} exercises`)
      }) }, icon('plus'), 'Add exercise'),
      h('h2', { class: 'section' }, 'Details'),
      h('label', { class: 'field' }, h('span', {}, 'Name'), name),
      h('p', { class: 'field-label' }, 'Planned days'),
      h('fieldset', { class: 'days' }, h('legend', { class: 'sr-only' }, 'Planned days'), ...dayButtons),
      h('label', { class: 'field' }, h('span', {}, 'Notes'), notes),
      h('div', { class: 'row more-actions' },
        h('button', { class: 'btn ghost', onclick: async () => {
          const copy: Workout = { ...structuredClone(draft), id: uid('w'), name: `${draft.name} (copy)`, days: [], updatedAt: Date.now() }
          await store.saveWorkout(copy)
          await reload()
          toast('Workout copied')
          go(`#/edit/${copy.id}`)
        } }, icon('copy'), 'Duplicate'),
        h('button', { class: 'btn ghost danger', onclick: async () => {
          const answer = await sheet('Delete workout', h('p', {}, `Delete "${draft.name}"? Logged sessions stay in your history.`), [{ label: 'Delete', value: 'yes', kind: 'danger' }])
          if (answer !== 'yes') return
          await store.deleteWorkout(draft.id)
          await reload()
          go('#/workouts')
        } }, icon('trash'), 'Delete workout')),
    ),
    h('div', { class: 'sticky' }, startHint, start),
  )
  drawExercises()
  requestAnimationFrame(grow)
}
