/** Saved setups (Life Time, Home, Court): choosing one, and editing what each has. */
import { state } from '../app'
import { gearLabel } from '../checkin'
import equipment from '../data/equipment.json'
import { ALL_GEAR, uid, type Setup } from '../model'
import { store } from '../store'
import { confirmAction, h, sheet, toast } from '../ui'

const KIND = equipment.gear as Record<string, { label: string; kind: 'grab' | 'station' }>

export function currentSetup(): Setup {
  const { setups, setup } = state.settings
  return setups.find((s) => s.id === setup) ?? setups[0]
}

export async function useSetup(id: string) {
  if (state.settings.setup === id) return
  state.settings = { ...state.settings, setup: id }
  await store.saveSettings(state.settings)
}

async function saveSetups(setups: Setup[], active = state.settings.setup) {
  state.settings = { ...state.settings, setups, setup: setups.some((s) => s.id === active) ? active : setups[0].id }
  await store.saveSettings(state.settings)
}

/** A row of setup chips. `onChange` runs after the choice is saved. */
export function setupChips(onChange: (setup: Setup) => void) {
  const wrap = h('div', { class: 'setup-chips', role: 'group', 'aria-label': 'Setup' })
  const paint = () => {
    const active = currentSetup().id
    wrap.replaceChildren(
      h('span', { class: 'chips-label' }, 'Setup'),
      ...state.settings.setups.map((s) => h('button', {
        class: 'chip choice', 'aria-pressed': String(s.id === active),
        onclick: async () => {
          await useSetup(s.id)
          paint()
          onChange(s)
        },
      }, s.name)),
    )
  }
  paint()
  return wrap
}

/** Edit a setup's name and equipment. Resolves true when something changed. */
export async function editSetup(setup: Setup | null): Promise<boolean> {
  const draft: Setup = setup ? structuredClone(setup) : { id: uid('set'), name: '', gear: [] }
  const name = h('input', { value: draft.name, placeholder: 'Office gym', 'aria-label': 'Setup name', autocomplete: 'off' })
  const box = (g: string) => {
    const input = h('input', { type: 'checkbox', checked: draft.gear.includes(g) })
    input.addEventListener('change', () => {
      draft.gear = input.checked ? [...draft.gear, g] : draft.gear.filter((x) => x !== g)
    })
    return h('label', { class: 'gear-check' }, input, h('span', {}, gearLabel(g)))
  }
  const sorted = [...ALL_GEAR].sort((a, b) => gearLabel(a).localeCompare(gearLabel(b)))
  const body = [
    h('label', {}, h('span', {}, 'Name'), name),
    h('p', { class: 'meta' }, 'Tick what this place has. Bodyweight exercises are always available.'),
    h('h3', { class: 'sub-head' }, 'Grab and go'),
    h('div', { class: 'checks' }, ...sorted.filter((g) => KIND[g]?.kind === 'grab').map(box)),
    h('h3', { class: 'sub-head' }, 'Stations and machines'),
    h('div', { class: 'checks' }, ...sorted.filter((g) => KIND[g]?.kind !== 'grab').map(box)),
  ]
  const actions: { label: string; value: string; kind?: 'primary' | 'danger' }[] = [{ label: 'Save', value: 'save', kind: 'primary' }]
  if (setup && state.settings.setups.length > 1) actions.push({ label: 'Delete setup', value: 'delete', kind: 'danger' })
  const choice = await sheet(setup ? `Edit ${setup.name}` : 'New setup', body, actions)
  if (choice === 'delete' && setup) {
    if (!(await confirmAction('Delete setup', `Delete ${setup.name}?`, 'Delete'))) return false
    await saveSetups(state.settings.setups.filter((s) => s.id !== setup.id))
    toast(`${setup.name} deleted`)
    return true
  }
  if (choice !== 'save') return false
  draft.name = name.value.trim() || 'My setup'
  const list = setup ? state.settings.setups.map((s) => (s.id === setup.id ? draft : s)) : [...state.settings.setups, draft]
  await saveSetups(list, setup ? state.settings.setup : draft.id)
  toast(`${draft.name} saved`)
  return true
}
