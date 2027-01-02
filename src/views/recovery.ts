/**
 * After a workout: sauna, steam room, hot tub and cold plunge rounds, each timed in minutes (or typed in),
 * saved in order on the session.
 */
import { onLeave, state } from '../app'
import { RECOVERY } from '../calories'
import { formatClock, type RecoveryKind, type Session } from '../model'
import { store } from '../store'
import { fill, h, header, icon, numberInput, readNumber, refill, toast } from '../ui'

/** Gym sessions offer recovery; home ones don't (no sauna in the living room). */
export const offersRecovery = (s: Session) => s.endedAt != null && s.setup !== 'home'

export const roundsText = (s: Session) => (s.recovery ?? []).map((r) => `${RECOVERY[r.kind].label} ${r.minutes} min`).join(' → ')

export function renderRecovery(root: HTMLElement, id: string) {
  const s = state.sessions.find((x) => x.id === id)
  if (!s) {
    fill(root, header('Recovery', { back: '#/history' }), h('p', { class: 'card' }, 'This workout no longer exists.'))
    return
  }
  let timer = 0
  onLeave(() => clearInterval(timer))
  const body = h('div', { class: 'recovery' })
  const save = async (next: Session['recovery']) => {
    s.recovery = next
    await store.saveSession(s)
  }

  const add = async (kind: RecoveryKind, minutes: number) => {
    await save([...(s.recovery ?? []), { kind, minutes, at: Date.now() }])
    toast(`${RECOVERY[kind].label}: ${minutes} min`)
    paint()
  }

  function paint() {
    clearInterval(timer)
    const rounds = s!.recovery ?? []
    refill(body,
      h('p', { class: 'meta' }, rounds.length ? 'Tap the next one when you move on.' : 'Nice work. Pick where you are, and it times the round.'),
      rounds.length > 0 && h('ol', { class: 'rounds' }, ...rounds.map((r, i) => h('li', {},
        h('span', { class: `dot kind-${r.kind}` }), h('span', { class: 'grow' }, `${RECOVERY[r.kind].label} · ${r.minutes} min`),
        h('button', { class: 'icon-btn', 'aria-label': `Remove ${RECOVERY[r.kind].label} round ${i + 1}`, onclick: async () => {
          const before = rounds
          await save(rounds.filter((_, k) => k !== i))
          paint()
          toast('Round removed', { label: 'Undo', run: async () => { await save(before); paint() } })
        } }, icon('close'))))),
      h('div', { class: 'recovery-grid' }, ...(Object.keys(RECOVERY) as RecoveryKind[]).map((k) =>
        h('button', { class: `recovery-btn kind-${k}`, onclick: () => run(k) }, RECOVERY[k].label))),
      h('a', { class: 'btn primary huge', href: `#/session/${s!.id}` }, rounds.length ? 'Done' : 'Skip recovery'),
    )
  }

  function run(kind: RecoveryKind) {
    const start = Date.now()
    const clock = h('p', { class: 'clock' }, '0:00')
    const typed = numberInput({ placeholder: '15', 'aria-label': 'Minutes' })
    timer = window.setInterval(() => { clock.textContent = formatClock((Date.now() - start) / 1000) }, 500)
    refill(body,
      h('div', { class: 'recovery-timer' },
        h('p', { class: 'hold-phase' }, RECOVERY[kind].label),
        clock,
        h('button', { class: 'btn primary huge', onclick: () => void add(kind, Math.max(1, Math.round((Date.now() - start) / 60e3))) }, icon('check'), 'Done, save it'),
        h('button', { class: 'btn ghost', onclick: paint }, 'Cancel')),
      h('details', { class: 'card' }, h('summary', {}, 'Phone stayed in the locker? Enter the minutes'),
        h('label', { class: 'field' }, h('span', {}, 'Minutes'), typed),
        h('button', { class: 'btn', onclick: () => {
          const m = readNumber(typed)
          if (!m || m > 120) return toast('Enter the minutes, for example 15.')
          void add(kind, Math.round(m))
        } }, 'Save')),
    )
  }

  fill(root, header('Recovery', { back: `#/session/${s.id}` }), body)
  paint()
}
