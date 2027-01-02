/**
 * The check-in before every workout: where it hurts (3D body), how long today and whether you hoop later,
 * what gear you can't get to (with swaps), then today's adjusted workout. Nothing here is saved until Start.
 */
import { go, info, onLeave, state } from '../app'
import { FOOT_ZONES, REGIONS, classifyTap, spotLabel, stressLevel, type FootZone, type Side, type Spot } from '../body'
import { SESSION_MINUTES, buildPlan, estimateMinutes, gearList, gentlerOptions, needsOf, spotStress, swapsOf, upsertSpot, type CheckIn, type Plan } from '../checkin'
import { nextWorkout } from '../programs'
import { mountBody, type BodyPicker } from '../demo'
import { formatTarget, uid, type Session, type Workout } from '../model'
import { store } from '../store'
import { unavailableAt } from '../library'
import { h, header, icon, refill, sheet, toast } from '../ui'
import { currentSetup, setupChips } from './setups'

/**
 * A workout that isn't a saved one: built on the spot, started from the editor before saving, or a program session.
 * Kept in sessionStorage too, so a refresh mid check-in doesn't lose it.
 */
let pending: Workout | null = null
const PENDING_KEY = 'hoops-pending-workout'
export function checkIn(workout: Workout) {
  pending = workout
  try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(workout)) } catch { /* memory is enough */ }
  go(`#/checkin/${encodeURIComponent(workout.id)}`)
}
function findWorkout(id: string): Workout | undefined {
  if (pending?.id === id) return pending
  const saved = state.workouts.find((w) => w.id === id)
  if (saved) return saved
  try {
    const stored = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as Workout | null
    if (stored?.id === id) return (pending = stored)
  } catch { /* fall through */ }
  // A program session can always be rebuilt from the program.
  const a = state.settings.program
  const next = a ? nextWorkout(a, state.sessions, state.settings.defaultRest) : null
  return next?.id === id ? next : undefined
}

/** The last session length chosen, so morning lifters aren't switched to Express without asking. */
const SPOTS_KEY = 'hoops-last-spots'
/** Sore or painful spots from your last check-in in the past 10 days, so they can come back with one tap. */
function recentSpots(): { spots: Spot[]; at: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(SPOTS_KEY) ?? 'null') as { spots: Spot[]; at: number } | null
    if (!v || Date.now() - v.at > 10 * 864e5) return null
    const spots = v.spots.filter((x) => x.severity !== 'stiff')
    return spots.length ? { spots, at: v.at } : null
  } catch { return null }
}
const LENGTH_KEY = 'hoops-length'
function lastLength(): 'express' | 'full' | null {
  try {
    const v = localStorage.getItem(LENGTH_KEY)
    return v === 'express' || v === 'full' ? v : null
  } catch { return null }
}

const SEVERITY: [Spot['severity'], string][] = [['stiff', 'Stiff'], ['sore', 'Sore'], ['painful', 'Painful']]
/** The list for when 3D can't load, or tapping is hard: grouped like a body, top to bottom. */
const LIST_GROUPS: [string, string[]][] = [
  ['Upper body', ['neck', 'shoulder', 'chest', 'upper-back', 'lats', 'biceps', 'triceps', 'elbow', 'forearm', 'wrist']],
  ['Core and hips', ['abs', 'obliques', 'lower-back', 'hip-flexor', 'glutes', 'hip', 'groin']],
  ['Legs and feet', ['quads', 'hamstrings', 'outer-thigh', 'knee', 'back-of-knee', 'shin', 'calf', 'ankle', 'foot']],
]

export function renderCheckin(root: HTMLElement, workoutId: string) {
  const source = findWorkout(workoutId)
  if (!source) {
    refill(root, header('Check in', { back: '#/today' }), h('div', { class: 'card' }, h('p', {}, 'That workout is no longer open. Start it again from Home.'), h('a', { class: 'btn primary', href: '#/today' }, 'Back to Home')))
    return
  }
  const workout: Workout = source
  const fullMinutes = estimateMinutes(workout)
  const expressMinutes = Math.min(SESSION_MINUTES.express, fullMinutes)
  const answers: CheckIn = {
    spots: [],
    // Whatever you chose last time; Full the first time.
    length: lastLength() ?? 'full',
    hoopingTonight: false,
    unavailable: [],
    picks: {},
  }
  const names = () => Object.fromEntries(workout.blocks.flatMap((b) => b.items.map((i) => [i.exercise, info(i.exercise).name])))
  let step = 0
  /** The equipment step starts from the setup once; going back keeps what was tapped. */
  let gearSeeded = false
  let body: BodyPicker | null = null
  onLeave(() => body?.dispose())
  /** The spot being described: set by a tap or the list, until it is added. */
  let draft: { region: string; side: Side; zone?: FootZone; point?: number[] } | null = null
  /** Where each sore spot was tapped, so removing one clears only its marker. */
  const spotPoints = new Map<string, number[]>()
  const markAll = (extra?: number[]) => body?.mark([...spotPoints.values(), ...(extra ? [extra] : [])])

  const steps = ["How's your body?", 'Today', 'Equipment', 'Your workout']
  const progress = () => h('ol', { class: 'steps', 'aria-label': 'Check-in steps' },
    ...steps.map((label, i) => h('li', { class: i === step ? 'on' : i < step ? 'done' : '', 'aria-current': i === step ? 'step' : null }, label)))

  const back = () => (step === 0 ? history.back() : show(step - 1))

  function show(next: number) {
    if (step === 0 && next !== 0) {
      body?.dispose()
      body = null
    }
    step = next
    const views = [painStep, todayStep, gearStep, previewStep]
    refill(root, header(step === 0 ? 'Check in' : workout.name, { back }), progress(), views[step]())
    window.scrollTo(0, 0)
  }

  // Step 1: where it hurts.
  function painStep() {
    const host = h('div', { class: 'demo body-pick' })
    const detail = h('div', { class: 'spot-detail', 'aria-live': 'polite' })
    const added = h('div', { class: 'spots' })
    const next = h('button', { class: 'btn primary huge', onclick: () => show(1) }, 'Nothing hurts. Next')
    const listToggle = h('button', { class: 'btn ghost wide', 'aria-expanded': 'false' }, 'Pick from a list instead')
    const list = h('div', { class: 'region-list', hidden: true },
      ...LIST_GROUPS.map(([group, ids]) => h('section', {},
        h('h3', {}, group),
        h('div', { class: 'chips' }, ...ids.map((id) => h('button', { class: 'chip', onclick: () => choose(id, REGIONS[id].sided ? draft?.side ?? 'right' : null) }, REGIONS[id].label))),
      )))
    listToggle.addEventListener('click', () => {
      list.hidden = !list.hidden
      listToggle.setAttribute('aria-expanded', String(!list.hidden))
      listToggle.textContent = list.hidden ? 'Pick from a list instead' : 'Hide the list'
    })

    function choose(region: string, side: Side, point?: number[]) {
      draft = { region, side, point }
      renderDetail()
    }

    function renderDetail() {
      if (!draft) {
        refill(detail, h('p', { class: 'hint' }, 'Tap the body where it hurts. Drag to turn it, pinch to zoom in on a foot or a calf.'))
        return
      }
      const d = draft
      const sideChips = REGIONS[d.region].sided && h('div', { class: 'chips', role: 'group', 'aria-label': 'Side' },
        ...(['left', 'right'] as const).map((s) => h('button', { class: 'chip choice', 'aria-pressed': String(d.side === s), onclick: () => { d.side = s; renderDetail() } }, s === 'left' ? 'Left' : 'Right')))
      const zoneChips = d.region === 'foot' && h('div', {},
        h('p', { class: 'label' }, 'Which part of the foot?'),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Part of the foot' },
          ...(Object.keys(FOOT_ZONES) as FootZone[]).map((z) => h('button', { class: 'chip choice', 'aria-pressed': String(d.zone === z), onclick: () => { d.zone = z; renderDetail() } }, FOOT_ZONES[z].label))))
      const ready = d.region !== 'foot' || d.zone
      refill(detail, h('div', { class: 'card spot-card' },
        h('h3', {}, spotLabel(d)),
        sideChips,
        zoneChips,
        h('p', { class: 'label' }, 'How does it feel?'),
        h('div', { class: 'severity' },
          ...SEVERITY.map(([value, label]) => h('button', {
            class: `btn sev-${value}`, disabled: !ready,
            onclick: () => {
              answers.spots = upsertSpot(answers.spots, { region: d.region, side: d.side, zone: d.zone, severity: value })
              if (d.point) spotPoints.set(spotLabel(d), d.point)
              markAll()
              draft = null
              renderDetail()
              renderAdded()
            },
          }, label))),
        h('button', { class: 'btn ghost', onclick: () => { draft = null; markAll(); renderDetail() } }, 'Not this'),
      ))
    }

    function renderAdded() {
      next.textContent = answers.spots.length ? 'Next' : 'Feeling good. Next'
      refill(added, ...answers.spots.map((s, i) => h('div', { class: 'spot-row' },
        h('span', { class: `dot sev-${s.severity}` }),
        h('span', { class: 'grow' }, `${spotLabel(s)}: ${s.severity}`),
        h('button', { class: 'icon-btn', 'aria-label': `Remove ${spotLabel(s)}`, onclick: () => {
          answers.spots.splice(i, 1)
          spotPoints.delete(spotLabel(s))
          markAll()
          renderAdded()
        } }, icon('close')),
      )))
    }

    void mountBody(host, state.settings.body, (hit) => {
      const { region, side } = classifyTap(hit.joint, hit.along, hit.normal)
      choose(region, side, hit.point)
      markAll(hit.point)
    }).then((picker) => {
      if (step !== 0) return picker?.dispose()
      body = picker
      if (!picker) {
        host.hidden = true
        list.hidden = false
        listToggle.hidden = true
      }
    })
    renderDetail()
    renderAdded()
    // Catch a sore spot before it gets worse: last check-in's spots, one tap to carry them over.
    const recent = answers.spots.length === 0 ? recentSpots() : null
    const recall = recent && h('div', { class: 'card recall' },
      h('p', {}, h('strong', {}, 'Last time: '), recent.spots.map((x) => `${spotLabel(x)} (${x.severity})`).join(', '),
        h('span', { class: 'meta' }, ` · ${(() => { const d = Math.round((Date.now() - recent.at) / 864e5); return d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago` })()}`)),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => {
          for (const x of recent.spots) answers.spots = upsertSpot(answers.spots, x)
          markAll(); renderAdded(); recall!.remove()
        } }, 'Still sore'),
        h('button', { class: 'btn ghost', onclick: () => recall!.remove() }, 'Feels better')))
    return h('div', { class: 'checkin' },
      recall, host, detail, added, listToggle, list,
      h('div', { class: 'row end sticky two-up' },
        // Nothing to report today: skip straight to the workout with your usual answers.
        h('button', { class: 'btn huge', onclick: startAsUsual }, 'Start as usual'),
        next,
      ),
    )
  }

  function startAsUsual() {
    answers.spots = []
    answers.hoopingTonight = false
    show(3)
  }

  // Step 2: how long, and hooping later.
  function todayStep() {
    const wrap = h('div', { class: 'checkin' })
    const paint = () => refill(wrap,
      h('h2', { class: 'section' }, 'How long do you have?'),
      h('div', { class: 'choices' },
        ...([
          ['express', 'Express', fullMinutes <= SESSION_MINUTES.express ? `About ${fullMinutes} min. Already fits, nothing cut.` : `About ${expressMinutes} min. Main lifts, fewer extras.`],
          ['full', 'Full', `About ${fullMinutes} min. The whole workout.`],
        ] as const).map(([value, title, text]) =>
          h('button', { class: 'choice-card', 'aria-pressed': String(answers.length === value), onclick: () => {
            answers.length = value
            try { localStorage.setItem(LENGTH_KEY, value) } catch { /* fine */ }
            paint()
          } },
            h('strong', {}, title), h('span', {}, text)))),
      state.settings.plays && h('h2', { class: 'section' }, 'Hooping later today?'),
      state.settings.plays && h('div', { class: 'choices' },
        ...([[true, 'Yes', 'Fewer jump sets, and leg sets stop a rep or two short.'], [false, 'No', 'Train as planned.']] as const).map(([value, title, text]) =>
          h('button', { class: 'choice-card', 'aria-pressed': String(answers.hoopingTonight === value), onclick: () => { answers.hoopingTonight = value; paint() } },
            h('strong', {}, title), h('span', {}, text)))),
      h('div', { class: 'row end sticky' }, h('button', { class: 'btn primary huge', onclick: () => show(2) }, 'Next')),
    )
    paint()
    return wrap
  }

  // Step 3: equipment, with swaps for whatever isn't there.
  function gearStep() {
    const wrap = h('div', { class: 'checkin' })
    const fromSetup = () => {
      answers.unavailable = unavailableAt(currentSetup(), gearList(workout).map((g) => g.id))
      answers.picks = {}
    }
    if (!gearSeeded) {
      fromSetup()
      gearSeeded = true
    }
    const chips = setupChips(() => {
      fromSetup()
      paint()
    })
    const paint = () => {
      const plan = buildPlan(workout, answers, names())
      const gear = gearList(workout, names())
      const row = (g: ReturnType<typeof gearList>[number]) => {
        const missing = answers.unavailable.includes(g.id)
        return h('li', { class: `gear ${missing ? 'missing' : ''}` },
          h('button', { class: 'gear-toggle', 'aria-pressed': String(missing), onclick: () => {
            answers.unavailable = missing ? answers.unavailable.filter((x) => x !== g.id) : [...answers.unavailable, g.id]
            paint()
          } },
            h('span', { class: 'gear-name' }, g.label),
            h('span', { class: 'gear-state' }, missing ? 'Not here' : 'Have it')),
          h('p', { class: 'meta' }, g.exercises.join(', ')),
        )
      }
      const grab = gear.filter((g) => g.kind === 'grab')
      const stations = gear.filter((g) => g.kind === 'station')
      // Exercises that changed because of missing gear, each with a way to pick another option.
      const affected = workout.blocks.flatMap((b) => b.items).filter((i) => needsOf(i.exercise).some((g) => answers.unavailable.includes(g)) || answers.picks?.[i.id])
      refill(wrap,
        chips,
        h('p', { class: 'hint' }, `Marked from your ${currentSetup().name} setup. Tap anything else you can't get to right now.`),
        grab.length > 0 && h('h2', { class: 'section' }, 'Grab and go'),
        grab.length > 0 && h('ul', { class: 'gear-list' }, ...grab.map(row)),
        stations.length > 0 && h('h2', { class: 'section' }, 'Stations and machines'),
        stations.length > 0 && h('ul', { class: 'gear-list' }, ...stations.map(row)),
        gear.length === 0 && h('p', { class: 'meta' }, 'This workout needs no equipment.'),
        affected.length > 0 && h('h2', { class: 'section' }, 'Swaps'),
        ...affected.map((item) => {
          const now = plan.workout.blocks.flatMap((b) => b.items).find((i) => i.id === item.id)
          const swapped = now && now.exercise !== item.exercise
          return h('div', { class: 'card swap-card' },
            h('p', { class: 'meta' }, info(item.exercise).name),
            h('h3', {}, swapped ? `→ ${info(now!.exercise).name}` : 'No good swap found'),
            swapped && h('p', { class: 'meta' }, `Needs ${needsOf(now!.exercise).map((g) => gear.find((x) => x.id === g)?.label ?? g).join(', ') || 'nothing'}`),
            h('button', { class: 'btn', onclick: () => pickSwap(item.exercise, item.id).then(paint) }, 'See other options'),
          )
        }),
        h('div', { class: 'row end sticky' }, h('button', { class: 'btn primary huge', onclick: () => show(3) }, 'See my workout')),
      )
    }
    paint()
    return wrap
  }

  /** A sheet of alternatives for one exercise: the ones you can do now first. */
  async function pickSwap(exercise: string, itemId: string) {
    const options = [exercise, ...swapsOf(exercise)]
    const usable = (id: string) => !needsOf(id).some((g) => answers.unavailable.includes(g))
    options.sort((a, b) => Number(usable(b)) - Number(usable(a)))
    const choice = await sheet(`Instead of ${info(exercise).name}`,
      h('p', { class: 'meta' }, 'Same muscles, different equipment. Dimmed ones need something you marked as not here.'),
      options.map((id) => ({
        label: `${id === exercise ? 'Keep: ' : ''}${info(id).name}${usable(id) ? '' : ' (missing gear)'}`,
        value: id,
        kind: answers.picks?.[itemId] === id ? ('primary' as const) : usable(id) ? undefined : ('muted' as const),
      })))
    if (!choice) return
    answers.picks ??= {}
    if (choice === exercise) delete answers.picks[itemId]
    else answers.picks[itemId] = choice
  }

  /** A pick made for a sore spot (not for missing gear), so the preview can offer to change it. */
  const spotSwapped = (itemId: string) => {
    const original = workout.blocks.flatMap((b) => b.items).find((i) => i.id === itemId)
    return !!original && !needsOf(original.exercise).some((g) => answers.unavailable.includes(g))
  }

  /** For an exercise that loads a sore spot: alternatives that don't, skip it today, or keep it and go light. */
  async function gentler(itemId: string) {
    const original = workout.blocks.flatMap((b) => b.items).find((i) => i.id === itemId)
    if (!original) return
    const have = gearList(workout).map((g) => g.id).filter((g) => !answers.unavailable.includes(g))
    const options = gentlerOptions(original.exercise, answers.spots, answers.unavailable, have)
    const where = answers.spots.filter((x) => x.severity !== 'stiff').map((x) => spotLabel(x).toLowerCase()).join(' or ')
    const level = (id: string) => stressLevel(spotStress(id, answers.spots)).toLowerCase()
    const choice = await sheet(`Instead of ${info(original.exercise).name}`, [
      h('p', { class: 'meta' }, options.length ? `Least stress on your ${where} first.` : `Nothing close enough spares your ${where}. Skip it, or keep it and go light.`),
    ], [
      ...options.map((id) => ({ label: `${info(id).name} · ${level(id)} stress`, value: id, kind: answers.picks?.[itemId] === id ? ('primary' as const) : undefined })),
      { label: `Keep ${info(original.exercise).name}, go light · ${level(original.exercise)} stress`, value: '__keep', kind: 'muted' as const },
      { label: 'Skip it today', value: '__skip', kind: 'muted' as const },
    ])
    if (!choice) return
    answers.picks ??= {}
    answers.skip = (answers.skip ?? []).filter((x) => x !== itemId)
    delete answers.picks[itemId]
    if (choice === '__skip') answers.skip.push(itemId)
    else if (choice !== '__keep') answers.picks[itemId] = choice
    const y = window.scrollY
    show(3)
    window.scrollTo(0, y)
    toast(choice === '__skip' ? 'Left out today' : choice === '__keep' ? 'Kept, go light' : `Swapped for ${info(choice).name}`)
  }

  // Step 4: today's workout.
  function previewStep() {
    const plan: Plan = buildPlan(workout, answers, names())
    const byItem = new Map(plan.changes.filter((c) => c.item).map((c) => [c.item!, c]))
    const summary = [
      ...answers.spots.map((s) => `${spotLabel(s)} ${s.severity}`),
      answers.length === 'express' ? 'Express' : 'Full',
      answers.hoopingTonight ? 'Hooping later' : '',
    ].filter(Boolean).join(' · ')
    const removed = plan.changes.filter((c) => c.kind === 'removed')
    return h('div', { class: 'checkin' },
      h('div', { class: 'card plan-head' },
        h('h3', {}, `About ${plan.minutes} min`),
        h('p', { class: 'meta' }, summary),
        h('p', { class: 'meta' }, plan.changes.length ? `${plan.changes.length} changes from the usual workout` : 'No changes from the usual workout'),
      ),
      ...plan.workout.blocks.map((block) => h('section', { class: `block ${block.items.length > 1 ? 'superset' : ''}` },
        ...block.items.map((item) => {
          const change = byItem.get(item.id)
          const flag = plan.flagged[item.id]
          return h('div', { class: 'plan-item' },
            h('div', { class: 'row between' },
              h('strong', {}, info(item.exercise).name),
              change && h('span', { class: `tag tag-${change.kind}` }, { added: 'Added', swapped: 'Swapped', 'fewer-sets': 'Fewer sets', removed: '', 'heads-up': 'Heads-up' }[change.kind])),
            h('p', { class: 'meta' }, formatTarget(item)),
            item.note && h('p', { class: 'meta' }, item.note),
            flag && h('p', { class: 'flag' }, flag),
            (flag?.startsWith('Loads your') || (answers.picks?.[item.id] && spotSwapped(item.id))) &&
              h('button', { class: 'btn small-btn', onclick: () => void gentler(item.id) }, flag ? 'Gentler options' : 'Change'),
          )
        }),
      )),
      removed.length > 0 && h('details', { class: 'card' },
        h('summary', {}, `Left out today (${removed.length})`),
        ...removed.map((c) => h('p', { class: 'meta' }, c.text))),
      h('div', { class: 'row end sticky' }, h('button', { class: 'btn primary huge', onclick: () => start(plan, summary) }, icon('play'), 'Start workout')),
    )
  }

  async function start(plan: Plan, summary: string) {
    // Program sessions aren't saved workouts, so the session always keeps its own copy.
    const changed = plan.changes.length > 0 || !state.workouts.some((w) => w.id === workout.id)
    const session: Session = {
      id: uid('s'), workout: workout.id, workoutName: workout.name, startedAt: Date.now(), endedAt: null, sets: [],
      plan: changed ? plan.workout : undefined,
      checkin: summary,
      setup: currentSetup().id,
    }
    try { localStorage.setItem(SPOTS_KEY, JSON.stringify({ spots: answers.spots, at: Date.now() })) } catch { /* fine */ }
    await store.saveSession(session)
    await store.setActiveSession(session.id)
    state.sessions.push(session)
    pending = null
    try { sessionStorage.removeItem(PENDING_KEY) } catch { /* fine */ }
    if (changed) toast('Workout adjusted for today')
    go(`#/play/${session.id}`)
  }

  show(0)
}
