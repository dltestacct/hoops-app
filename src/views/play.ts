import { go, info, onLeave, state } from '../app'
import { mountDemo, type Demo } from '../demo'
import { buildSteps, formatClock, formatDuration, formatTarget, lastSets, targetNumber, type Session, type SetLog, type Step } from '../model'
import { project, projectionLabel } from '../progress'
import { store } from '../store'
import { h, icon, numberInput, readNumber, sheet, toast, fill, refill } from '../ui'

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
  const steps = buildSteps(workout)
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
      { label: 'Discard this workout', value: 'discard', kind: 'danger' },
    ])
    if (choice === 'finish') await finish()
    if (choice === 'discard') {
      await store.deleteSession(live.id)
      await store.setActiveSession(null)
      state.sessions = state.sessions.filter((s) => s.id !== live.id)
      go('#/today')
    }
  }

  /** Today's target from past sessions: the weight and reps to aim for on every set. */
  const projectionFor = (step: Step) =>
    project(step.item, state.sessions.filter((s) => s.id !== live.id), { units: state.settings.units, inSeason: state.settings.inSeason })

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

    if (demoFor !== step.item.exercise) {
      demoFor = step.item.exercise
      demo?.dispose()
      demo = null
      if (ex.hasDemo) {
        const want = step.item.exercise
        void mountDemo(demoHost, want, state.settings.body).then((d) => {
          if (demoFor === want) demo = d
          else d?.dispose()
        })
      } else {
        demoHost.classList.remove('loading')
        demoHost.replaceChildren(h('div', { class: 'cues' }, h('strong', {}, 'How to do it'), h('p', {}, ex.cues || 'No 3D demo for this exercise.')))
      }
    }

    const unit = step.item.unit
    const weight = numberInput({ value: prefillWeight(step), placeholder: '0', 'aria-label': `Weight in ${state.settings.units}`, class: 'big' })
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
        weight: readNumber(weight), amount: readNumber(amount), unit, at: Date.now(),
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

    refill(panel, 
      h('div', { class: 'now' },
        h('p', { class: 'eyebrow' }, `${step.label.length > 1 ? `${step.label} · ` : ''}Set ${step.set} of ${step.item.sets}`),
        h('h2', {}, h('a', { href: `#/exercise/${encodeURIComponent(step.item.exercise)}` }, ex.name)),
        h('p', { class: 'target' }, formatTarget(step.item)),
        step.item.note && h('p', { class: 'note' }, step.item.note),
        target.reason !== 'first' && h('p', { class: `today-target reason-${target.reason}` },
          h('strong', {}, `Today: ${projectionLabel(target, unit, state.settings.units)}`), h('span', {}, target.text)),
        h('p', { class: 'meta' }, `Last time: ${prevText}`),
      ),
      h('div', { class: 'log-grid' },
        h('label', {}, h('span', {}, `Weight (${state.settings.units})`), stepper(weight, state.settings.units === 'lb' ? 5 : 2.5, 'Weight')),
        h('label', {}, h('span', {}, UNIT_WORD[unit]), stepper(amount, unit === 'sec' ? 5 : 1, UNIT_WORD[unit])),
      ),
      h('button', { class: 'btn primary huge', onclick: log }, icon('check'), 'Log set'),
      h('div', { class: 'row between' },
        h('button', { class: 'btn ghost', disabled: index === 0, onclick: () => { index = Math.max(0, index - 1); showStep() } }, 'Previous'),
        h('span', { class: 'meta' }, `${live.sets.length} of ${steps.length} sets`),
        h('button', { class: 'btn ghost', onclick: () => { index++; showStep() } }, 'Skip'),
      ),
      next.length > 0 && h('div', { class: 'up-next' }, h('p', { class: 'eyebrow' }, 'Up next'),
        h('ol', {}, ...next.map((s) => h('li', {}, `${info(s.item.exercise).name}`, h('small', {}, ` set ${s.set}`))))),
    )
  }

  function showRest(seconds: number) {
    let end = Date.now() + seconds * 1000
    let total = seconds
    const clock = h('p', { class: 'clock', 'aria-hidden': 'true' }, formatClock(seconds))
    const ring = h('div', { class: 'ring', style: '--p: 1' }, clock)
    const status = h('p', { class: 'sr-only', 'aria-live': 'polite' }, `Rest ${formatClock(seconds)}`)
    const up = steps[index]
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
        h('p', { class: 'eyebrow' }, 'Rest'),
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
    refill(panel, 
      h('div', { class: 'done' },
        icon('check'),
        h('h2', {}, 'Workout complete'),
        h('p', { class: 'meta' }, `${live.sets.length} sets in ${formatDuration(Date.now() - live.startedAt)}`),
        h('button', { class: 'btn primary huge', onclick: finish }, 'Save workout'),
        h('button', { class: 'btn ghost', onclick: () => { index = Math.max(0, steps.length - 1); showStep() } }, 'Go back to the last set'),
      ),
    )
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
