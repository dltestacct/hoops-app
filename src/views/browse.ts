/**
 * Add exercise: search by name at the top, or pick a muscle group and choose from its exercises, easy to hard.
 * Exercises the current setup can't do show their swap, and adding one adds the swap.
 */
import { state } from '../app'
import { libraryExercise, searchLibrary } from '../catalog'
import { GROUPS, LEVEL_NAMES, browse, choiceOf, groupCounts, levelOf, missingFrom, pickFor, type Choice, type Level } from '../library'
import { bestSwap, gearLabel, needsOf, swapsOf } from '../checkin'
import { mountDemo, type Demo } from '../demo'
import { uid, type Item } from '../model'
import { EXTRA_EXERCISES } from '../seed'
import { GOALS, prescribe, recommendedOrder, rxLabel, type Goal } from '../prescribe'
import { store } from '../store'
import { h, icon, refill, sheet, toast, trapFocus } from '../ui'
import { currentSetup, editSetup, setupChips } from './setups'

/** Where the browser was left, so reopening it lands in the same group while building a workout. */
const last: { group: string | null; level: Level | null; only: boolean } = { group: null, level: null, only: false }

/** The cart survives closing the browser until its exercises are added. */
const kept: { cart: string[]; swappedFor: Map<string, string> } = { cart: [], swappedFor: new Map() }

const GOAL_KEY = 'hoops-goal'
function savedGoal(): Goal {
  try {
    const g = localStorage.getItem(GOAL_KEY)
    if (GOALS.some(([id]) => id === g)) return g as Goal
  } catch {
    /* No storage: use the default. */
  }
  return 'strength'
}

const gearText = (ids: string[]) => ids.map((g) => gearLabel(g).toLowerCase()).join(', ')

/**
 * Opens the browser. Exercises go into a cart; review it, pick a goal, and every one is added at once with the
 * recommended sets, reps and rest for that goal.
 */
export function pickExercises(onAdd: (items: Omit<Item, 'id'>[]) => void) {
  const query = h('input', { type: 'search', placeholder: 'Search 680 exercises by name', 'aria-label': 'Search exercises', autocomplete: 'off', enterkeyhint: 'search' })
  const body = h('div', { class: 'browse', 'aria-live': 'polite' })
  let release = () => {}
  const close = () => {
    demo?.dispose()
    release()
    overlay.remove()
    // Closing keeps the cart for next time instead of silently emptying it.
    kept.cart = cart
    kept.swappedFor = swappedFor
    if (cart.length) toast(`${cart.length} ${cart.length === 1 ? 'exercise' : 'exercises'} kept in your cart`)
  }
  /** Exercise ids in the cart, with what each replaced when it is a swap. */
  let cart: string[] = [...kept.cart]
  const swappedFor = new Map<string, string>(kept.swappedFor)
  let goal = savedGoal()
  let reviewing = false
  /** Exercises opened from the list, newest last: back goes to the one before. */
  const previews: string[] = []
  let demo: Demo | null = null
  let demoFor = ''
  let previewHost: HTMLElement | null = null
  const openPreview = (id: string) => {
    previews.push(id)
    paint()
    overlay.scrollTo(0, 0)
  }
  let ordered = false
  const inCart = (id: string) => cart.includes(id)
  const toggle = (id: string, original?: string) => {
    if (inCart(id)) {
      cart = cart.filter((x) => x !== id)
      swappedFor.delete(id)
    } else {
      cart.push(id)
      if (original && original !== id) swappedFor.set(id, original)
      ordered = false
    }
    paint()
  }

  /** A row for one exercise. Tapping adds what fits the setup; a missing-gear row also offers the original. */
  /**
   * A row for one exercise. Tapping it opens its preview (3D rep and similar exercises); the + puts what fits the setup
   * in the cart. A missing-gear row also offers the original.
   */
  const row = (c: Choice) => {
    const missing = c.missing.length > 0
    const swapName = c.swap ? searchName(c.swap) : null
    const target = pickFor(c)
    const added = inCart(target)
    return h('li', { class: `pick ${missing ? 'missing' : ''} ${added ? 'in-cart' : ''}` },
      h('div', { class: 'pick-line' },
        h('button', { class: 'list-row', 'aria-label': c.name, onclick: () => openPreview(c.id) },
          h('span', { class: 'grow' },
            h('strong', {}, c.name),
            missing
              ? h('small', { class: 'miss' }, `No ${gearText(c.missing)} at ${currentSetup().name}${swapName ? ` · adds ${swapName}` : ' · no swap'}`)
              : h('small', {}, c.needs.length ? gearText(c.needs) : 'No equipment'),
            h('span', { class: `lvl lvl-${c.level}` }, LEVEL_NAMES[c.level])),
          thumb(c.id)),
        h('button', {
          class: 'cart-btn', 'aria-pressed': String(added),
          'aria-label': added ? `Remove ${searchName(target)} from cart` : `Add ${searchName(target)} to cart`,
          onclick: () => toggle(target, c.id),
        }, icon(added ? 'check' : 'plus'))),
      missing && !inCart(c.id) && h('button', { class: 'link-btn', onclick: () => toggle(c.id) }, `Add ${c.name} anyway`),
    )
  }
  /** A still of the exercise mid-rep, made ahead of time by tools/thumbs. */
  const thumb = (id: string) => {
    if (!libraryExercise(id)) return null
    const img = h('img', { class: 'thumb', src: `./thumbs/${id}.webp`, alt: '', loading: 'lazy', decoding: 'async', width: 64, height: 64 })
    img.addEventListener('error', () => img.remove())
    return img
  }
  const searchName = (id: string) => libraryExercise(id)?.name ?? EXTRA_EXERCISES.find((e) => e.id === id)?.name ?? id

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
    const mine = state.custom.filter((c) => !EXTRA_EXERCISES.some((e) => e.id === c.id) && (!q || c.name.toLowerCase().includes(q.toLowerCase())))
    if (!mine.length || (!q && last.group)) return []
    return [h('section', {},
      h('h3', { class: 'level-head' }, 'Your exercises'),
      h('ul', { class: 'list' }, ...mine.map((c) => h('li', { class: `pick ${inCart(c.id) ? 'in-cart' : ''}` }, h('button', { class: 'list-row', 'aria-pressed': String(inCart(c.id)), onclick: () => toggle(c.id) },
        h('span', { class: 'grow' }, h('strong', {}, c.name), h('small', {}, 'Your exercise, written cues')),
        h('span', { class: 'cart-btn', 'aria-hidden': 'true' }, icon(inCart(c.id) ? 'check' : 'plus')))))))]
  }

  const nameOf = (id: string) => state.custom.find((c) => c.id === id)?.name ?? libraryExercise(id)?.name ?? id

  /** The cart: pick a goal, check the order, add everything. */
  const showReview = () => {
    if (!ordered) {
      cart = recommendedOrder(cart)
      ordered = true
    }
    const moveBy = (i: number, by: -1 | 1) => {
      const j = i + by
      if (j < 0 || j >= cart.length) return
      ;[cart[i], cart[j]] = [cart[j], cart[i]]
      paint()
    }
    refill(body,
      h('div', { class: 'row group-head' },
        h('button', { class: 'icon-btn', 'aria-label': 'Keep browsing', onclick: () => { reviewing = false; paint() } }, icon('back')),
        h('h2', {}, `Your cart · ${cart.length}`)),
      h('p', { class: 'label' }, 'What are you training for?'),
      h('div', { class: 'goals', role: 'group', 'aria-label': 'Goal' },
        ...GOALS.map(([id, label, text]) => h('button', {
          class: 'choice-card goal', 'aria-pressed': String(goal === id),
          onclick: () => {
            goal = id
            try { localStorage.setItem(GOAL_KEY, id) } catch { /* fine */ }
            paint()
          },
        }, h('strong', {}, label), h('span', {}, text)))),
      h('p', { class: 'hint' }, 'Sets, reps and rest follow standard guidelines for this goal. Put in the order a session should run: warmup, jumps, main lifts, then accessories and core.'),
      h('ul', { class: 'list cart-list' }, ...cart.map((id, i) => h('li', { class: 'cart-row' },
        h('span', { class: 'grow' },
          h('strong', {}, nameOf(id)),
          h('small', {}, rxLabel(prescribe(id, goal, state.settings.defaultRest))),
          swappedFor.has(id) && h('small', { class: 'swap-note' }, `Instead of ${nameOf(swappedFor.get(id)!)}`)),
        h('button', { class: 'icon-btn', 'aria-label': `Move ${nameOf(id)} up`, disabled: i === 0, onclick: () => moveBy(i, -1) }, icon('up')),
        h('button', { class: 'icon-btn', 'aria-label': `Move ${nameOf(id)} down`, disabled: i === cart.length - 1, onclick: () => moveBy(i, 1) }, icon('down')),
        h('button', { class: 'icon-btn', 'aria-label': `Remove ${nameOf(id)}`, onclick: () => toggle(id) }, icon('close'))))),
      cart.length === 0 && h('p', { class: 'hint' }, 'The cart is empty. Go back and tap + on what you want.'),
    )
  }

  const bar = h('div', { class: 'cart-bar' })
  const paintBar = () => {
    refill(bar,
      reviewing
        ? h('button', { class: 'btn primary huge', disabled: cart.length === 0, onclick: () => {
          const items = cart.map((id) => prescribe(id, goal, state.settings.defaultRest))
          cart = []
          swappedFor.clear()
          close()
          onAdd(items)
        } }, icon('plus'), `Add ${cart.length} to workout`)
        : cart.length > 0 && h('button', { class: 'btn primary huge cart-open', onclick: () => { reviewing = true; previews.length = 0; query.value = ''; paint() } },
          h('span', { class: 'cart-count' }, String(cart.length)), `in cart · Review`),
    )
    bar.hidden = !reviewing && cart.length === 0
  }

  /** One exercise: the 3D rep, add to cart, and similar exercises that might suit better. */
  const showPreview = (id: string) => {
    const setup = currentSetup()
    const c = choiceOf(id, setup)
    const lib = libraryExercise(id)
    const target = pickFor(c)
    const added = inCart(target)
    // Keep the same 3D view when only the cart changed, so the rep doesn't reload.
    const host = demoFor === id && previewHost ? previewHost : h('div', { class: 'demo preview-demo' })
    previewHost = host
    const similar = swapsOf(id).map((x) => choiceOf(x, setup))
    refill(body,
      h('div', { class: 'row group-head' },
        h('button', { class: 'icon-btn', 'aria-label': 'Back to the list', onclick: () => { previews.pop(); paint() } }, icon('back')),
        h('h2', { class: 'preview-title' }, c.name)),
      host,
      h('div', { class: 'row preview-meta' },
        h('span', { class: `lvl lvl-${c.level}` }, LEVEL_NAMES[c.level]),
        h('span', { class: 'meta' }, c.needs.length ? gearText(c.needs) : 'No equipment')),
      lib && h('p', { class: 'meta' }, `Works ${lib.muscles.filter(([, s]) => s >= 0.5).map(([m]) => m.toLowerCase()).join(', ')}`),
      c.missing.length > 0 && h('p', { class: 'flag' }, `No ${gearText(c.missing)} at ${setup.name}.${c.swap ? ` The cart gets ${searchName(c.swap)} instead.` : ''}`),
      h('div', { class: 'row' },
        h('button', { class: `btn ${added ? '' : 'primary'} grow-btn`, onclick: () => toggle(target, id) },
          icon(added ? 'check' : 'plus'), added ? 'In cart · remove' : c.missing.length && c.swap ? `Add ${searchName(c.swap)} to cart` : 'Add to cart'),
        c.missing.length > 0 && !inCart(id) && h('button', { class: 'btn ghost', onclick: () => toggle(id) }, 'Add anyway')),
      similar.length > 0 && h('h3', { class: 'level-head' }, 'Similar exercises'),
      similar.length > 0 && h('p', { class: 'hint' }, 'Same muscles and movement, different equipment or difficulty.'),
      similar.length > 0 && h('ul', { class: 'list' }, ...similar.map(row)),
    )
    if (!lib) {
      // Built-in exercises without a 3D demo show their cues instead.
      demo?.dispose()
      demo = null
      demoFor = id
      host.replaceChildren(h('div', { class: 'cues' }, h('strong', {}, 'How to do it'), h('p', {}, state.custom.find((x) => x.id === id)?.cues ?? EXTRA_EXERCISES.find((x) => x.id === id)?.cues ?? '')))
    } else if (demoFor !== id) {
      demo?.dispose()
      demo = null
      demoFor = id
      void mountDemo(host, id, state.settings.body).then((d) => {
        if (demoFor !== id) return d?.dispose()
        demo = d
      })
    }
  }

  function paint() {
    const q = query.value.trim()
    if (!previews.length && demo) {
      demo.dispose()
      demo = null
      demoFor = ''
    }
    if (previews.length) showPreview(previews[previews.length - 1])
    else if (reviewing) showReview()
    else if (q) showSearch(q)
    else if (last.group) showGroup(last.group)
    else showGroups()
    searchBar.style.display = reviewing || previews.length ? 'none' : ''
    makeOwnBtn.style.display = reviewing || previews.length ? 'none' : ''
    paintBar()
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
    query.value = ''
    toggle(custom.id)
    toast(`${title} is in your cart`)
  }

  const searchBar = h('div', { class: 'search-bar single' }, query)
  const makeOwnBtn = h('button', { class: 'btn wide', onclick: makeOwn }, icon('plus'), 'Make your own exercise')
  const overlay = h('div', { class: 'overlay with-cart', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Add exercise' },
    h('header', { class: 'top' },
      h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, icon('close')),
      h('h1', {}, 'Add exercise'),
      h('span', { class: 'icon-btn spacer' }),
    ),
    searchBar,
    body,
    makeOwnBtn,
    bar,
  )
  document.body.append(overlay)
  release = trapFocus(overlay, close)
  paint()
  query.focus({ preventScroll: true })
}
