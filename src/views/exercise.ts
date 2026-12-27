import { info, onLeave, state } from '../app'
import { libraryExercise } from '../catalog'
import { mountDemo } from '../demo'
import { lastSets } from '../model'
import { h, header, fill } from '../ui'

export function renderExercise(root: HTMLElement, id: string) {
  const ex = info(id)
  const lib = libraryExercise(id)
  const back = () => (history.length > 1 ? history.back() : (location.hash = '#/workouts'))
  const stage = h('div', { class: 'demo tall' })
  const mistakeButtons: HTMLButtonElement[] = []
  let active: string | null = null

  fill(root, header(ex.name, { back }), stage)

  if (lib) {
    let disposed = false
    const ready = mountDemo(stage, id, state.settings.body)
    ready.then((d) => { if (disposed) d?.dispose() })
    onLeave(() => {
      disposed = true
      void ready.then((d) => d?.dispose())
    })

    const pick = async (mistake: [string, string, string] | null, button?: HTMLButtonElement) => {
      const demo = await ready
      if (!demo) return
      const same = mistake && active === mistake[0]
      active = same || !mistake ? null : mistake[0]
      demo.show(active ? { id: mistake![0], region: mistake![1] } : null, Boolean(active))
      mistakeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === button && Boolean(active))))
    }

    fill(root, 
      h('section', { class: 'card' },
        h('h3', {}, 'Common mistakes'),
        h('p', { class: 'meta' }, 'Tap one to see it on the body. Tap again for the right form.'),
        h('div', { class: 'chips' }, ...lib.mistakes.map((m) => {
          const b = h('button', { class: 'chip', 'aria-pressed': 'false' }, m[2])
          b.addEventListener('click', () => void pick(m, b))
          mistakeButtons.push(b)
          return b
        })),
      ),
      h('section', { class: 'card' },
        h('h3', {}, 'Muscles worked'),
        h('ul', { class: 'muscles' }, ...lib.muscles.map(([name, share]) =>
          h('li', {}, h('span', {}, name), h('span', { class: 'bar', style: `--w:${Math.round(share * 100)}%`, 'aria-label': `${Math.round(share * 100)} percent` })))),
      ),
    )
  } else {
    stage.replaceChildren(h('div', { class: 'cues' }, h('strong', {}, 'How to do it'), h('p', {}, ex.cues || 'No cues written yet.')))
  }

  const last = lastSets(state.sessions.filter((s) => s.endedAt), id)
  if (last.length) {
    fill(root, h('section', { class: 'card' }, h('h3', {}, 'Last time'),
      h('p', {}, last.map((l) => `${l.weight != null ? `${l.weight} ${state.settings.units} x ` : ''}${l.amount ?? '?'}`).join(', '))))
  }
}
