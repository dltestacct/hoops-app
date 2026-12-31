/**
 * Add exercise: search by name at the top, or pick a muscle group and choose from its exercises, easy to hard.
 * Exercises the current setup can't do show their swap, and adding one adds the swap.
 */
import { state } from '../app'
import { libraryExercise, searchLibrary } from '../catalog'
import { GROUPS, LEVEL_NAMES, browse, groupCounts, levelOf, missingFrom, pickFor, type Choice, type Level } from '../library'
import { bestSwap, gearLabel, needsOf } from '../checkin'
import { uid } from '../model'
import { store } from '../store'
import { h, icon, refill, sheet, toast } from '../ui'
import { currentSetup, editSetup, setupChips } from './setups'

/** Where the browser was left, so reopening it lands in the same group while building a workout. */
const last: { group: string | null; level: Level | null; only: boolean } = { group: null, level: null, only: false }

const gearText = (ids: string[]) => ids.map((g) => gearLabel(g).toLowerCase()).join(', ')

export function pickExercise(onPick: (exerciseId: string) => void) {
  const query = h('input', { type: 'search', placeholder: 'Search 680 exercises by name', 'aria-label': 'Search exercises', autocomplete: 'off', enterkeyhint: 'search' })
  const body = h('div', { class: 'browse', 'aria-live': 'polite' })
  const close = () => overlay.remove()
  const choose = (id: string) => {
    close()
    onPick(id)
  }

  /** A row for one exercise. Tapping adds what fits the setup; a missing-gear row also offers the original. */
  const row = (c: Choice) => {
    const missing = c.missing.length > 0
    const swapName = c.swap ? searchName(c.swap) : null
    return h('li', { class: `pick ${missing ? 'missing' : ''}` },
      h('button', { class: 'list-row', onclick: () => choose(pickFor(c)), 'aria-label': missing && swapName ? `${c.name}: no ${gearText(c.missing)} here, adds ${swapName}` : c.name },
        h('span', { class: 'grow' },
          h('strong', {}, c.name),
          missing
            ? h('small', { class: 'miss' }, `No ${gearText(c.missing)} at ${currentSetup().name}${swapName ? ` · adds ${swapName}` : ' · no swap'}`)
            : h('small', {}, c.needs.length ? gearText(c.needs) : 'No equipment')),
        h('span', { class: `lvl lvl-${c.level}` }, LEVEL_NAMES[c.level])),
      missing && h('button', { class: 'link-btn', onclick: () => choose(c.id) }, `Add ${c.name} anyway`),
    )
  }
  const searchName = (id: string) => libraryExercise(id)?.name ?? id

  const setupRow = () => h('div', { class: 'row between setup-row' },
    setupChips(() => paint()),
    h('button', { class: 'icon-btn', 'aria-label': 'Edit setups', onclick: async () => { if (await editSetup(currentSetup())) paint() } }, icon('gear')))

  const showGroups = () => {
    const counts = groupCounts()
    refill(body,
      setupRow(),
      h('div', { class: 'groups' },
        ...Object.entries(GROUPS).map(([id, g]) => h('button', { class: 'group-tile', onclick: () => { last.group = id; last.level = null; paint() } },
          h('strong', {}, g.label), h('small', {}, g.blurb), h('span', { class: 'count' }, `${counts[id] ?? 0} exercises`)))),
      ...customList(''),
    )
  }

  const showGroup = (group: string) => {
    const setup = currentSetup()
    const list = browse(group, setup, { level: last.level ?? undefined, onlyAvailable: last.only })
    const levelChip = (lv: Level | null, label: string) => h('button', {
      class: 'chip choice', 'aria-pressed': String(last.level === lv), onclick: () => { last.level = lv; paint() },
    }, label)
    const sections = ([1, 2, 3] as Level[]).map((lv) => [lv, list.filter((c) => c.level === lv)] as const).filter(([, cs]) => cs.length)
    refill(body,
      h('div', { class: 'row group-head' },
        h('button', { class: 'icon-btn', 'aria-label': 'All muscle groups', onclick: () => { last.group = null; paint() } }, icon('back')),
        h('h2', {}, GROUPS[group].label)),
      setupRow(),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Difficulty' },
        levelChip(null, 'All'), levelChip(1, 'Easy'), levelChip(2, 'Medium'), levelChip(3, 'Hard')),
      h('label', { class: 'toggle' },
        h('input', { type: 'checkbox', checked: last.only, onchange: (e: Event) => { last.only = (e.target as HTMLInputElement).checked; paint() } }),
        h('span', {}, `Only what ${setup.name} has`)),
      ...sections.map(([lv, cs]) => h('section', {},
        h('h3', { class: `level-head lvl-${lv}` }, `${LEVEL_NAMES[lv]} · ${cs.length}`),
        h('ul', { class: 'list' }, ...cs.map(row)))),
      list.length === 0 && h('p', { class: 'hint' }, `Nothing here for ${setup.name}. Turn off "Only what ${setup.name} has" to see swaps.`),
    )
  }

  /** Search results, rated and checked against the setup like the group lists. */
  const showSearch = (q: string) => {
    const setup = currentSetup()
    const absent = missingFrom(setup)
    const hits: Choice[] = searchLibrary(q).map((e) => {
      const needs = needsOf(e.id)
      const missing = needs.filter((g) => absent.includes(g))
      return { id: e.id, name: e.name, level: levelOf(e.id) ?? 2, needs, missing, swap: missing.length ? bestSwap(e.id, absent, [], setup.gear) : null }
    })
    const own = customList(q)
    refill(body,
      setupRow(),
      ...own,
      hits.length > 0 && h('ul', { class: 'list results' }, ...hits.map(row)),
      hits.length === 0 && own.length === 0 && h('p', { class: 'hint' }, 'No match. Make it your own exercise below.'),
    )
  }

  /** Exercises you made yourself, which have no group or level. */
  function customList(q: string) {
    const mine = state.custom.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()))
    if (!mine.length || (!q && last.group)) return []
    return [h('section', {},
      h('h3', { class: 'level-head' }, 'Your exercises'),
      h('ul', { class: 'list' }, ...mine.map((c) => h('li', {}, h('button', { class: 'list-row', onclick: () => choose(c.id) },
        h('span', { class: 'grow' }, h('strong', {}, c.name), h('small', {}, 'Your exercise, written cues')))))))]
  }

  function paint() {
    const q = query.value.trim()
    if (q) showSearch(q)
    else if (last.group) showGroup(last.group)
    else showGroups()
  }
  query.addEventListener('input', paint)

  const makeOwn = async () => {
    const name = h('input', { value: query.value.trim(), placeholder: 'Defensive slides', 'aria-label': 'Exercise name', autocomplete: 'off' })
    const cues = h('textarea', { rows: 4, placeholder: 'How to do it, in a few short cues', 'aria-label': 'Coaching cues' })
    const choice = await sheet('Your own exercise', [h('label', {}, h('span', {}, 'Name'), name), h('label', {}, h('span', {}, 'Cues'), cues)], [{ label: 'Add exercise', value: 'add', kind: 'primary' }])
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
    h('div', { class: 'search-bar single' }, query),
    body,
    h('button', { class: 'btn wide', onclick: makeOwn }, icon('plus'), 'Make your own exercise'),
  )
  document.body.append(overlay)
  paint()
}
