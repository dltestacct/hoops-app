import { go, info, reload, state } from '../app'
import { MUSCLE_GROUPS, searchLibrary } from '../catalog'
import { buildSteps, joinWithAbove, move, splitItem, uid, type Block, type Item, type Unit, type Workout } from '../model'
import { store } from '../store'
import { confirmAction, h, header, icon, numberInput, readNumber, sheet, toast, fill, refill } from '../ui'
import { startWorkout } from './today'

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const DAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function renderWorkouts(root: HTMLElement) {
  const create = async () => {
    const w: Workout = { id: uid('w'), name: 'New workout', days: [], blocks: [], updatedAt: Date.now() }
    await store.saveWorkout(w)
    await reload()
    go(`#/workout/${w.id}`)
  }
  fill(root, 
    header('Workouts', { action: h('button', { class: 'icon-btn', 'aria-label': 'New workout', onclick: create }, icon('plus')) }),
    state.workouts.length === 0
      ? h('article', { class: 'card empty' }, h('p', {}, 'No workouts yet.'), h('button', { class: 'btn primary', onclick: create }, icon('plus'), 'New workout'))
      : h('ul', { class: 'list' }, ...state.workouts.map((w) =>
        h('li', {}, h('a', { href: `#/workout/${w.id}`, class: 'list-row' },
          h('span', { class: 'grow' }, h('strong', {}, w.name), h('small', {}, `${buildSteps(w).length} sets${w.days.length ? `, ${w.days.map((d) => DAY_LABELS[d].slice(0, 3)).join(' ')}` : ''}`)),
          icon('back'),
        )))),
    h('button', { class: 'btn wide', onclick: create }, icon('plus'), 'New workout'),
  )
}

export function renderEditor(root: HTMLElement, id: string) {
  const found = state.workouts.find((w) => w.id === id)
  if (!found) {
    fill(root, header('Workout', { back: '#/workouts' }), h('p', { class: 'card' }, 'This workout no longer exists.'))
    return
  }
  let draft: Workout = structuredClone(found)

  const save = async (next: Workout, redraw = true) => {
    draft = { ...next, updatedAt: Date.now() }
    await store.saveWorkout(draft)
    const i = state.workouts.findIndex((w) => w.id === draft.id)
    state.workouts[i] = draft
    if (redraw) draw()
  }
  const setBlocks = (blocks: Block[]) => save({ ...draft, blocks })
  const updateItem = (b: number, i: number, patch: Partial<Item>) =>
    setBlocks(draft.blocks.map((block, bi) => bi !== b ? block : { ...block, items: block.items.map((it, ii) => ii === i ? { ...it, ...patch } : it) }))

  const body = h('div', { class: 'editor' })

  function itemRow(block: Block, b: number, it: Item, i: number) {
    const ex = info(it.exercise)
    const superset = block.items.length > 1
    const sets = numberInput({ value: it.sets, 'aria-label': `Sets for ${ex.name}`, class: 'small' })
    sets.addEventListener('change', () => updateItem(b, i, { sets: Math.max(0, Math.min(20, Math.round(readNumber(sets) ?? it.sets))) }))
    const target = h('input', { value: it.target, 'aria-label': `Target for ${ex.name}`, class: 'small', inputmode: 'text', autocomplete: 'off' })
    target.addEventListener('change', () => updateItem(b, i, { target: target.value.trim() || it.target }))
    const unit = h('select', { 'aria-label': `Unit for ${ex.name}` },
      ...(['reps', 'sec', 'yd'] as Unit[]).map((u) => h('option', { value: u, selected: it.unit === u }, u === 'sec' ? 'sec' : u === 'yd' ? 'yd' : 'reps')))
    unit.addEventListener('change', () => updateItem(b, i, { unit: unit.value as Unit }))
    const side = h('input', { type: 'checkbox', checked: it.perSide, id: `side-${it.id}` })
    side.addEventListener('change', () => updateItem(b, i, { perSide: side.checked }))
    const rest = numberInput({ value: it.rest, 'aria-label': `Rest seconds after ${ex.name}`, class: 'small' })
    rest.addEventListener('change', () => updateItem(b, i, { rest: Math.max(0, Math.min(900, Math.round(readNumber(rest) ?? it.rest))) }))
    const note = h('input', { value: it.note ?? '', placeholder: 'Note (optional)', 'aria-label': `Note for ${ex.name}`, autocomplete: 'off' })
    note.addEventListener('change', () => updateItem(b, i, { note: note.value.trim() || undefined }))

    const last = i === block.items.length - 1
    return h('div', { class: 'item' },
      h('div', { class: 'item-head' },
        superset && h('span', { class: 'letter' }, String.fromCharCode(65 + i)),
        h('a', { class: 'grow item-name', href: `#/exercise/${encodeURIComponent(it.exercise)}` }, ex.name, ex.hasDemo && icon('cube', '3D demo')),
        superset && h('button', { class: 'icon-btn', 'aria-label': `Take ${ex.name} out of the superset`, onclick: () => setBlocks(splitItem(draft.blocks, b, i)) }, icon('unlink')),
        h('button', { class: 'icon-btn', 'aria-label': `Remove ${ex.name}`, onclick: async () => {
          if (!(await confirmAction('Remove exercise', `Remove ${ex.name} from this workout?`, 'Remove'))) return
          const blocks = draft.blocks.map((bl, bi) => bi !== b ? bl : { ...bl, items: bl.items.filter((_, ii) => ii !== i) }).filter((bl) => bl.items.length)
          setBlocks(blocks)
        } }, icon('trash')),
      ),
      h('div', { class: 'fields' },
        h('label', {}, h('span', {}, 'Sets'), sets),
        h('label', {}, h('span', {}, 'Target'), target),
        h('label', {}, h('span', {}, 'Unit'), unit),
        h('label', {}, h('span', {}, superset && !last ? 'Rest after (s)' : 'Rest (s)'), rest),
      ),
      h('div', { class: 'fields two' },
        h('label', { class: 'check', for: `side-${it.id}` }, side, h('span', {}, 'Per side')),
        note,
      ),
    )
  }

  function draw() {
    const name = h('input', { value: draft.name, class: 'title-input', 'aria-label': 'Workout name', autocomplete: 'off' })
    name.addEventListener('change', () => save({ ...draft, name: name.value.trim() || 'Untitled workout' }, false))
    const note = h('textarea', { rows: 2, placeholder: 'Notes for this workout (optional)', 'aria-label': 'Workout notes' }, draft.note ?? '')
    note.addEventListener('change', () => save({ ...draft, note: note.value.trim() || undefined }, false))

    refill(body, 
      name,
      h('fieldset', { class: 'days' }, h('legend', {}, 'Planned days'),
        ...DAY_LETTERS.map((letter, d) => h('button', {
          class: 'day', 'aria-pressed': String(draft.days.includes(d)), 'aria-label': DAY_LABELS[d],
          onclick: () => save({ ...draft, days: draft.days.includes(d) ? draft.days.filter((x) => x !== d) : [...draft.days, d].sort() }),
        }, letter))),
      note,
      draft.blocks.length === 0 && h('p', { class: 'hint' }, 'Add your first exercise. To superset two exercises, add both, then tap the link button on the second one.'),
      ...draft.blocks.map((block, b) => h('section', { class: `block ${block.items.length > 1 ? 'superset' : ''}` },
        h('div', { class: 'block-head' },
          h('span', { class: 'block-label' }, block.items.length > 1 ? `Superset of ${block.items.length}` : `Exercise ${b + 1}`),
          b > 0 && h('button', { class: 'icon-btn', 'aria-label': 'Superset with the exercise above', title: 'Superset with above', onclick: () => setBlocks(joinWithAbove(draft.blocks, b)) }, icon('link')),
          h('button', { class: 'icon-btn', 'aria-label': 'Move up', disabled: b === 0, onclick: () => setBlocks(move(draft.blocks, b, -1)) }, icon('up')),
          h('button', { class: 'icon-btn', 'aria-label': 'Move down', disabled: b === draft.blocks.length - 1, onclick: () => setBlocks(move(draft.blocks, b, 1)) }, icon('down')),
        ),
        ...block.items.map((it, i) => itemRow(block, b, it, i)),
      )),
      h('button', { class: 'btn wide', onclick: () => pickExercise((exercise) => {
        const item: Item = { id: uid('i'), exercise, sets: 3, target: '8', unit: 'reps', perSide: false, rest: state.settings.defaultRest }
        setBlocks([...draft.blocks, { id: uid('b'), items: [item] }])
        toast(`Added ${info(exercise).name}`)
      }) }, icon('plus'), 'Add exercise'),
      h('div', { class: 'row end' },
        h('button', { class: 'btn primary', disabled: buildSteps(draft).length === 0, onclick: () => startWorkout(draft) }, icon('play'), 'Start workout'),
        h('button', { class: 'btn ghost', onclick: async () => {
          const copy: Workout = { ...structuredClone(draft), id: uid('w'), name: `${draft.name} (copy)`, days: [], updatedAt: Date.now() }
          await store.saveWorkout(copy)
          await reload()
          toast('Workout copied')
          go(`#/workout/${copy.id}`)
        } }, icon('copy'), 'Duplicate'),
        h('button', { class: 'btn ghost danger', onclick: async () => {
          if (!(await confirmAction('Delete workout', `Delete "${draft.name}"? Logged sessions stay in your history.`, 'Delete'))) return
          await store.deleteWorkout(draft.id)
          await reload()
          go('#/workouts')
        } }, icon('trash'), 'Delete'),
      ),
    )
  }

  fill(root, header('Edit workout', { back: '#/workouts' }), body)
  draw()
}

/** Full-screen search over the library, plus making an exercise of your own. */
export function pickExercise(onPick: (exerciseId: string) => void) {
  const query = h('input', { type: 'search', placeholder: 'Search 680 exercises', 'aria-label': 'Search exercises', autocomplete: 'off', enterkeyhint: 'search' })
  const muscle = h('select', { 'aria-label': 'Main muscle' }, h('option', { value: '' }, 'All muscles'), ...MUSCLE_GROUPS.map((m) => h('option', { value: m }, m)))
  const results = h('ul', { class: 'list results', 'aria-live': 'polite' })
  const close = () => overlay.remove()
  const choose = (id: string) => {
    close()
    onPick(id)
  }

  const fill = () => {
    const q = query.value.trim()
    const custom = state.custom.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()))
    const hits = searchLibrary(q, muscle.value)
    refill(results, 
      ...(!muscle.value ? custom : []).map((c) => h('li', {}, h('button', { class: 'list-row', onclick: () => choose(c.id) },
        h('span', { class: 'grow' }, h('strong', {}, c.name), h('small', {}, 'Your exercise, written cues')),
      ))),
      ...hits.map((e) => h('li', {}, h('button', { class: 'list-row', onclick: () => choose(e.id) },
        h('span', { class: 'grow' }, h('strong', {}, e.name), h('small', {}, e.muscles.slice(0, 3).map(([m]) => m).join(', '))),
        icon('cube', '3D demo'),
      ))),
      hits.length === 0 && custom.length === 0 ? h('li', { class: 'hint' }, 'No match. Make it your own exercise below.') : null,
    )
  }
  query.addEventListener('input', fill)
  muscle.addEventListener('change', fill)

  const makeOwn = async () => {
    const name = h('input', { value: query.value.trim(), placeholder: 'Defensive slides', 'aria-label': 'Exercise name', autocomplete: 'off' })
    const cues = h('textarea', { rows: 4, placeholder: 'How to do it, in a few short cues', 'aria-label': 'Coaching cues' })
    const error = h('p', { class: 'error', 'aria-live': 'polite' })
    const choice = await sheet('Your own exercise', [h('label', {}, h('span', {}, 'Name'), name), h('label', {}, h('span', {}, 'Cues'), cues), error], [{ label: 'Add exercise', value: 'add', kind: 'primary' }])
    if (choice !== 'add') return
    const title = name.value.trim()
    if (!title) {
      toast('Give the exercise a name first.')
      return
    }
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'exercise'
    const custom = { id: `custom:${slug}-${uid().slice(-4)}`, name: title, cues: cues.value.trim() }
    await store.saveCustom(custom)
    state.custom.push(custom)
    choose(custom.id)
  }

  const overlay = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Add exercise' },
    h('header', { class: 'top' },
      h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, icon('close')),
      h('h1', {}, 'Add exercise'),
      h('span', { class: 'icon-btn spacer' }),
    ),
    h('div', { class: 'search-bar' }, query, muscle),
    results,
    h('button', { class: 'btn wide', onclick: makeOwn }, icon('plus'), 'Make your own exercise'),
  )
  document.body.append(overlay)
  fill()
  query.focus()
}
