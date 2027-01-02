import { go, info, onLeave, state } from '../app'
import { mountDemo, type Demo } from '../demo'
import { buildSteps, formatClock, formatDuration, formatTarget, lastSets, targetNumber, type Metric, type Session, type SetLog, type Step, type Workout } from '../model'
import { project, projectionLabel } from '../progress'
import { latestBodyweight } from '../benchmarks'
import { celebrateNew } from './badges'
import { offersRecovery } from './recovery'
import { store } from '../store'
import { confirmAction, h, icon, numberInput, readNumber, sheet, toast, fill, refill } from '../ui'
import { libraryExercise } from '../catalog'
import { needsOf } from '../checkin'
import { uid } from '../model'
import { programById, programProgress, planWeeks } from '../programs'

const UNIT_WORD = { reps: 'Reps', sec: 'Seconds', yd: 'Yards' } as const

/** Keeps the screen on during a workout, and asks again when the app comes back to the front. */
function keepAwake() {
  let lock: WakeLockSentinel | null = null
  const ask = async () => {
    if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
    try {
      lock = await navigator.wakeLock.request('screen')
    } catch {
      /* Low battery mode can refuse; the workout still works. */
    }
  }
  const onVisible = () => void ask()
  void ask()
  document.addEventListener('visibilitychange', onVisible)
  onLeave(() => {
    document.removeEventListener('visibilitychange', onVisible)
    void lock?.release()
  })
}

let audio: AudioContext | null = null
/** Three short beeps and a buzz where the phone allows it. iPhones don't vibrate from the web. */
function alarm() {
  try {
    audio ??= new AudioContext()
    const t = audio.currentTime
    for (let i = 0; i < 3; i++) {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.0001, t + i * 0.22)
      gain.gain.exponentialRampToValueAtTime(0.4, t + i * 0.22 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.16)
      osc.connect(gain).connect(audio.destination)
      osc.start(t + i * 0.22)
      osc.stop(t + i * 0.22 + 0.18)
    }
  } catch {
    /* No sound available. */
  }
  navigator.vibrate?.([200, 100, 200])
}
/** iOS only plays sound after a tap; the first tap on Log set unlocks it. */
function unlockAudio() {
  try {
    audio ??= new AudioContext()
    void audio.resume()
  } catch {
    /* ignore */
  }
}

export function renderPlay(root: HTMLElement, sessionId: string) {
  const session = state.sessions.find((s) => s.id === sessionId)
  const workout = session && (session.plan ?? state.workouts.find((w) => w.id === session.workout))
  if (!session || !workout) {
    fill(root, h('div', { class: 'card' }, h('p', {}, 'This workout session could not be found.'), h('a', { class: 'btn', href: '#/today' }, 'Back to today')))
    return
  }
  if (session.endedAt) {
    go(`#/session/${session.id}`)
    return
  }
  const live: Session = session
  const plan: Workout = workout
  const steps = buildSteps(plan)
  const isLogged = (s: Step) => live.sets.some((l) => l.item === s.item.id && l.set === s.set)
  let index = Math.max(0, steps.findIndex((s) => !isLogged(s)))
  if (steps.every(isLogged)) index = steps.length

  keepAwake()
  root.classList.add('playing')
  onLeave(() => root.classList.remove('playing'))

  const demoHost = h('div', { class: 'demo' })
  let demo: Demo | null = null
  let demoFor = ''
  onLeave(() => demo?.dispose())

  let restTimer = 0
  onLeave(() => clearInterval(restTimer))
  const panel = h('div', { class: 'play-panel' })

  const persist = async () => {
    await store.saveSession(live)
  }

  async function finish() {
    clearInterval(restTimer)
    live.endedAt = Date.now()
    await persist()
    await store.setActiveSession(null)
    toast('Workout saved')
    go(`#/session/${live.id}`)
  }

  async function askFinish() {
    const left = steps.filter((s) => !isLogged(s)).length
    const choice = await sheet('End workout?', h('p', {}, left ? `${left} sets are not logged. Logged sets are kept.` : 'Every set is logged.'), [
      { label: 'Save and finish', value: 'finish', kind: 'primary' },
      { label: 'Leave, finish later', value: 'later' },
      { label: 'Discard this workout', value: 'discard', kind: 'danger' },
    ])
    if (choice === 'finish') await finish()
    // The session stays open; Home shows a Continue card.
    if (choice === 'later') go('#/today')
    if (choice === 'discard') {
      const n = live.sets.length
      if (n && !(await confirmAction('Discard workout', `Delete ${n} logged ${n === 1 ? 'set' : 'sets'}? This can't be undone.`, `Delete ${n} ${n === 1 ? 'set' : 'sets'}`))) return
      await store.deleteSession(live.id)
      await store.setActiveSession(null)
      state.sessions = state.sessions.filter((s) => s.id !== live.id)
      go('#/today')
    }
  }

  /** The 3D demo (or written cues) for an exercise, reused across sets of the same one. */
  function showDemo(exercise: string) {
    if (demoFor === exercise) return
    demoFor = exercise
    demo?.dispose()
    demo = null
    const ex = info(exercise)
    if (ex.hasDemo) {
      void mountDemo(demoHost, exercise, state.settings.body).then((d) => {
        if (demoFor === exercise) demo = d
        else d?.dispose()
      })
    } else {
      demoHost.classList.remove('loading')
      demoHost.replaceChildren(h('div', { class: 'cues' }, h('strong', {}, 'How to do it'), h('p', {}, ex.cues || 'No 3D demo for this exercise.')))
    }
  }

  /** Form cues in a sheet, so checking form never leaves the player or loses typed numbers. */
  function showForm(exercise: string) {
    const lib = libraryExercise(exercise)
    const ex = info(exercise)
    const body = lib
      ? [h('p', { class: 'meta' }, `Works ${ex.muscles.slice(0, 3).join(', ').toLowerCase()}.`),
        h('p', { class: 'label' }, 'Common mistakes to avoid'),
        h('ul', { class: 'form-list' }, ...lib.mistakes.map(([, , label]) => h('li', {}, label)))]
      : [h('p', {}, ex.cues || 'No cues written for this exercise yet.')]
    void sheet(ex.name, body, [])
  }

  /** Today's target from past sessions: the weight and reps to aim for on every set. */
  const projectionFor = (step: Step) =>
    project(step.item, state.sessions.filter((s) => s.id !== live.id), { units: state.settings.units, inSeason: state.settings.inSeason, bodyweight: latestBodyweight(state.settings.metrics) })

  function prefillWeight(step: Step): string {
    // A set already logged today wins: you may have changed the weight.
    const here = [...live.sets].reverse().find((l) => l.item === step.item.id && l.weight != null)
    if (here) return String(here.weight)
    const target = projectionFor(step)
    if (target.weight != null) return String(target.weight)
    const before = lastSets(state.sessions.filter((s) => s.id !== live.id), step.item.exercise)
    const match = before.find((l) => l.set === step.set) ?? before.at(-1)
    return match?.weight != null ? String(match.weight) : ''
  }

  function stepper(input: HTMLInputElement, by: number, label: string) {
    const nudge = (sign: number) => {
      const now = readNumber(input) ?? 0
      input.value = String(Math.max(0, Math.round((now + sign * by) * 100) / 100))
    }
    return h('div', { class: 'stepper' },
      h('button', { class: 'step-btn', 'aria-label': `${label} minus ${by}`, onclick: () => nudge(-1) }, '−'),
      input,
      h('button', { class: 'step-btn', 'aria-label': `${label} plus ${by}`, onclick: () => nudge(1) }, '+'),
    )
  }

  function showStep() {
    clearInterval(restTimer)
    if (index >= steps.length) return showDone()
    const step = steps[index]
    const ex = info(step.item.exercise)

    showDemo(step.item.exercise)

    const unit = step.item.unit
    const weight = numberInput({ value: prefillWeight(step), placeholder: '0', 'aria-label': `Weight in ${state.settings.units}`, class: 'big' })
    // Timed, distance and bodyweight sets hide the weight box unless you add weight yourself.
    const usesWeight = unit === 'reps' && (needsOf(step.item.exercise).length > 0 || weight.value !== '')
    const weightField = h('label', { hidden: !usesWeight }, h('span', {}, `Weight (${state.settings.units})`), stepper(weight, state.settings.units === 'lb' ? 5 : 2.5, 'Weight'))
    const addWeight = !usesWeight && h('button', { class: 'link-btn add-weight', onclick: (e: Event) => {
      weightField.hidden = false
      ;(e.currentTarget as HTMLElement).remove()
      weight.focus()
    } }, 'Add weight')
    const target = projectionFor(step)
    const amount = numberInput({ value: target.reason === 'first' ? targetNumber(step.item.target) ?? '' : target.amount, placeholder: '0', 'aria-label': UNIT_WORD[unit], class: 'big' })
    const previous = lastSets(state.sessions.filter((s) => s.id !== live.id), step.item.exercise)
    const prevText = previous.length
      ? previous.map((l) => `${l.weight != null ? `${l.weight} x ` : ''}${l.amount ?? '?'}`).join(', ')
      : 'First time'
    const next = steps.slice(index + 1, index + 4)

    const log = async () => {
      unlockAudio()
      const entry: SetLog = {
        item: step.item.id, exercise: step.item.exercise, set: step.set,
        // An empty amount counts as the target, never a blank entry.
        weight: weightField.hidden ? null : readNumber(weight), amount: readNumber(amount) ?? targetNumber(step.item.target) ?? null, unit, at: Date.now(),
      }
      live.sets = live.sets.filter((l) => !(l.item === entry.item && l.set === entry.set))
      live.sets.push(entry)
      await persist()
      const rest = step.rest
      index++
      while (index < steps.length && isLogged(steps[index])) index++
      if (index >= steps.length) return showDone()
      if (rest > 0) showRest(rest)
      else showStep()
    }

    const logButton = () => h('button', { class: 'btn primary huge', onclick: log }, icon('check'), 'Log set')
    const inputs = () => [
      h('div', { class: `log-grid ${usesWeight ? '' : 'single'}` },
        weightField,
        h('label', {}, h('span', {}, UNIT_WORD[unit]), stepper(amount, unit === 'sec' ? 5 : 1, UNIT_WORD[unit])),
      ),
      addWeight,
    ]
    const holdArea = h('div', { class: 'hold-area' })
    // Timed sets: a Start button runs a get-ready count, then the hold (each side if one-sided), then Log set.
    const idle = () => refill(holdArea, ...inputs(), ...(unit === 'sec'
      ? [h('button', { class: 'btn primary huge', onclick: runTimer }, icon('play'), `Start ${readNumber(amount) ?? targetNumber(step.item.target) ?? 30}s`),
        h('button', { class: 'link-btn', onclick: log }, 'Log without the timer')]
      : [logButton()]))

    function runTimer() {
      unlockAudio()
      const hold = readNumber(amount) ?? targetNumber(step.item.target) ?? 30
      const phases: { label: string; secs: number; counts: boolean }[] = [{ label: 'Get ready', secs: 3, counts: false }]
      if (step.item.perSide) phases.push({ label: 'First side', secs: hold, counts: true }, { label: 'Switch sides', secs: 5, counts: false }, { label: 'Second side', secs: hold, counts: true })
      else phases.push({ label: 'Hold', secs: hold, counts: true })
      let p = 0
      let end = Date.now() + phases[0].secs * 1000
      let held = 0
      const title = h('p', { class: 'hold-phase', 'aria-live': 'assertive' }, phases[0].label)
      const clock = h('p', { class: 'clock', 'aria-hidden': 'true' }, String(phases[0].secs))
      const ring = h('div', { class: 'ring', style: '--p: 1' }, clock)
      const finish = (secs: number, early: boolean) => {
        clearInterval(restTimer)
        if (!early) alarm()
        amount.value = String(Math.round(secs))
        refill(holdArea,
          h('p', { class: 'hold-done' }, early ? `Stopped at ${Math.round(secs)}s` : `Done: ${Math.round(secs)}s${step.item.perSide ? ' each side' : ''}`),
          ...inputs(), logButton(),
          h('button', { class: 'btn ghost', onclick: runTimer }, 'Run it again'))
      }
      const tick = () => {
        const left = (end - Date.now()) / 1000
        const ph = phases[p]
        clock.textContent = String(Math.max(0, Math.ceil(left)))
        ring.style.setProperty('--p', String(Math.max(0, Math.min(1, left / ph.secs))))
        if (left > 0) return
        if (ph.counts) held = ph.secs
        p++
        if (p >= phases.length) return finish(hold, false)
        alarm()
        end = Date.now() + phases[p].secs * 1000
        title.textContent = phases[p].label
        ring.classList.toggle('ready', !phases[p].counts)
      }
      ring.classList.add('ready')
      refill(holdArea,
        h('div', { class: 'hold-timer' }, title, ring,
          h('div', { class: 'row center' },
            h('button', { class: 'btn', onclick: () => { clearInterval(restTimer); idle() } }, 'Cancel'),
            h('button', { class: 'btn primary', onclick: () => {
              const ph = phases[p]
              finish(ph.counts ? Math.max(held, ph.secs - Math.max(0, (end - Date.now()) / 1000)) : held, true)
            } }, 'Stop'))))
      clearInterval(restTimer)
      restTimer = window.setInterval(tick, 200)
    }
    idle()

    refill(panel, 
      h('div', { class: 'now' },
        h('h2', {}, ex.name),
        h('p', { class: 'set-count' }, `${step.label.length > 1 ? `${step.label} · ` : ''}Set ${step.set} of ${step.item.sets}`,
          h('button', { class: 'link-btn form-link', onclick: () => showForm(step.item.exercise) }, icon('info'), 'Form tips')),
        h('p', { class: 'target' }, formatTarget(step.item)),
        step.item.note && h('p', { class: 'note' }, step.item.note),
        target.reason !== 'first' && h('p', { class: `today-target reason-${target.reason}` },
          h('strong', {}, `Today: ${projectionLabel(target, unit, state.settings.units)}`), h('span', {}, target.text)),
        h('p', { class: 'meta' }, `Last time: ${prevText}`),
      ),
      holdArea,
      h('div', { class: 'row between' },
        h('button', { class: 'btn ghost', disabled: index === 0, onclick: () => { index = Math.max(0, index - 1); showStep() } }, 'Previous'),
        h('span', { class: 'meta' }, `${live.sets.length} of ${steps.length} sets`),
        h('button', { class: 'btn ghost', onclick: () => { index++; showStep() } }, 'Skip'),
      ),
      next.length > 0 && h('div', { class: 'up-next' }, h('h3', { class: 'up-next-title' }, 'Up next · tap to jump'),
        h('ol', {}, ...next.map((s) => h('li', {}, h('button', { class: 'up-next-item', onclick: () => { index = steps.indexOf(s); showStep() } },
          info(s.item.exercise).name, h('small', {}, ` set ${s.set}`)))))),
    )
  }

  function showRest(seconds: number) {
    let end = Date.now() + seconds * 1000
    let total = seconds
    const clock = h('p', { class: 'clock', 'aria-hidden': 'true' }, formatClock(seconds))
    const ring = h('div', { class: 'ring', style: '--p: 1' }, clock)
    const status = h('p', { class: 'sr-only', 'aria-live': 'polite' }, `Rest ${formatClock(seconds)}`)
    const up = steps[index]
    // Rest is when you set up the next movement, so show it.
    if (up) showDemo(up.item.exercise)
    const tick = () => {
      const left = (end - Date.now()) / 1000
      clock.textContent = formatClock(left)
      ring.style.setProperty('--p', String(Math.max(0, Math.min(1, left / Math.max(1, total)))))
      if (left <= 0) {
        clearInterval(restTimer)
        alarm()
        showStep()
      }
    }
    refill(panel, 
      h('div', { class: 'rest' },
        h('h2', { class: 'rest-title' }, 'Rest'),
        ring, status,
        h('div', { class: 'row center' },
          h('button', { class: 'btn', onclick: () => { end -= 15000; total = Math.max(1, total - 15); tick() } }, '−15s'),
          h('button', { class: 'btn', onclick: () => { end += 15000; total += 15; tick() } }, '+15s'),
          h('button', { class: 'btn primary', onclick: () => showStep() }, 'Skip rest'),
        ),
        up && h('p', { class: 'meta' }, `Next: ${info(up.item.exercise).name}, set ${up.set} of ${up.item.sets}`),
      ),
    )
    restTimer = window.setInterval(tick, 250)
  }

  function showDone() {
    clearInterval(restTimer)
    const skipped = steps.filter((st) => !isLogged(st))
    // Sets left unlogged: say so instead of celebrating.
    if (skipped.length) {
      refill(panel,
        h('div', { class: 'done' },
          h('h2', {}, `${skipped.length} ${skipped.length === 1 ? 'set' : 'sets'} skipped`),
          h('p', { class: 'meta' }, `${live.sets.length} of ${steps.length} sets logged.`),
          h('button', { class: 'btn primary huge', onclick: () => { index = steps.indexOf(skipped[0]); showStep() } }, 'Go back to skipped sets'),
          h('button', { class: 'btn', onclick: () => void autoFinish() }, 'Finish anyway'),
        ),
      )
      return
    }
    void autoFinish()
  }

  /** Every set is in: the session counts straight away, with Undo in case the last tap was a mistake. */
  async function autoFinish() {
    clearInterval(restTimer)
    live.endedAt = Date.now()
    await persist()
    await store.setActiveSession(null)
    const a = state.settings.program
    const p = a && programById(a.id)
    const inProgram = !!(a && p && live.workout.startsWith(`prog:${a.id}:`))
    const prog = inProgram ? programProgress(a!, state.sessions) : null
    const unsaved = !live.workout.startsWith('prog:') && !state.workouts.some((w) => w.id === live.workout)
    const badgeSlot = h('div')
    void celebrateNew().then((card) => card && badgeSlot.replaceWith(card))
    refill(panel,
      h('div', { class: 'done' },
        icon('check'),
        h('h2', {}, 'Workout saved'),
        h('p', { class: 'meta' }, `${live.sets.length} sets in ${formatDuration(live.endedAt - live.startedAt)}`),
        prog && p && h('div', { class: 'done-program' },
          h('p', { class: 'label' }, `${p.name} · Week ${prog.week} of ${planWeeks(p, a!.weeks).length}`),
          h('div', { class: 'pbar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': prog.total, 'aria-valuenow': prog.done, 'aria-label': 'Program progress' },
            h('span', { style: `width:${Math.round(prog.pct * 100)}%` })),
          h('p', { class: 'meta' }, prog.complete ? 'Program complete. Retest and pick your next one.' : `${prog.done} of ${prog.total} workouts done`)),
        badgeSlot,
        live.workoutName === 'Test day' && testResults(),
        unsaved && h('button', { class: 'btn', onclick: saveAsWorkout }, icon('plus'), 'Save as a workout'),
        offersRecovery(live) && h('a', { class: 'btn huge', href: `#/recovery/${live.id}` }, icon('plus'), 'Add recovery'),
        h('a', { class: 'btn primary huge', href: `#/session/${live.id}` }, 'See summary'),
        h('button', { class: 'btn ghost', onclick: undoLast }, 'Undo last set'),
      ),
    )
  }

  /** After a test day: log the jumps and body weight so the Benchmarks board on Home fills in. */
  function testResults() {
    const plays = state.settings.plays
    const fields = ([
      plays && ['vertical', 'Standing vertical (in)', '24'],
      plays && ['vertical-run', 'Running vertical (in)', '28'],
      ['bodyweight', `Body weight (${state.settings.units})`, '190'],
    ].filter(Boolean) as [Metric['kind'], string, string][]).map(([kind, label, ph]) => ({ kind, input: numberInput({ placeholder: ph, 'aria-label': label }), label }))
    const box = h('div', { class: 'card test-results' },
      h('h3', { class: 'card-title' }, 'Log your test results'),
      ...fields.map((f) => h('label', { class: 'field' }, h('span', {}, f.label), f.input)),
      h('button', { class: 'btn primary', onclick: async () => {
        const at = Date.now()
        const added = fields.flatMap((f) => { const v = readNumber(f.input); return v != null && v > 0 ? [{ kind: f.kind, value: v, at }] : [] })
        if (!added.length) return toast('Enter at least one result')
        state.settings = { ...state.settings, metrics: [...state.settings.metrics, ...added] }
        await store.saveSettings(state.settings)
        refill(box, h('p', { class: 'meta' }, 'Saved to your Benchmarks on Home.'))
      } }, 'Save results'))
    return box
  }

  async function undoLast() {
    live.endedAt = null
    live.sets.pop()
    await persist()
    await store.setActiveSession(live.id)
    index = Math.max(0, steps.findIndex((st) => !isLogged(st)))
    showStep()
  }

  /** A workout built on the spot can be kept for next time. */
  async function saveAsWorkout(e: Event) {
    const btn = e.currentTarget as HTMLButtonElement
    const name = h('input', { value: plan.name === `Today's workout` ? '' : plan.name, placeholder: 'Upper body quick', 'aria-label': 'Workout name', autocomplete: 'off' })
    const ok = await sheet('Save as a workout', h('label', {}, h('span', {}, 'Name'), name), [{ label: 'Save', value: 'save', kind: 'primary' }])
    if (ok !== 'save') return
    const saved: Workout = { ...structuredClone(plan), id: uid('w'), name: name.value.trim() || 'My workout', days: [], updatedAt: Date.now() }
    await store.saveWorkout(saved)
    state.workouts.push(saved)
    btn.remove()
    toast(`Saved to your workouts`)
  }

  fill(root, 
    h('header', { class: 'top play-top' },
      h('button', { class: 'icon-btn', 'aria-label': 'End workout', onclick: askFinish }, icon('close')),
      h('h1', {}, workout.name),
      h('span', { class: 'icon-btn spacer' }),
    ),
    // Side by side on a wide screen: the 3D demo left, logging right.
    h('div', { class: 'play-body' }, demoHost, panel),
  )
  showStep()
}

/** Sets left in a session: planned sets not logged yet. */
export function setsLeft(s: Session): { left: number; total: number } {
  const plan = s.plan ?? state.workouts.find((w) => w.id === s.workout)
  if (!plan) return { left: 0, total: 0 }
  const steps = buildSteps(plan)
  const left = steps.filter((st) => !s.sets.some((l) => l.item === st.item.id && l.set === st.set)).length
  return { left, total: steps.length }
}

/** Reopens a finished session where you left off. Only one workout is open at a time. */
export async function continueSession(s: Session) {
  const open = state.sessions.find((x) => x.endedAt == null && x.id !== s.id)
  if (open) {
    toast(`Finish "${open.workoutName}" first`)
    go(`#/play/${open.id}`)
    return
  }
  s.endedAt = null
  await store.saveSession(s)
  await store.setActiveSession(s.id)
  go(`#/play/${s.id}`)
}
