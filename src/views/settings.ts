import { reload, state } from '../app'
import { parseBackup, type Settings } from '../model'
import { store } from '../store'
import { confirmAction, h, header, icon, numberInput, readNumber, toast, fill, refill } from '../ui'
import { currentSetup, editSetup } from './setups'

export function renderSettings(root: HTMLElement) {
  const s = state.settings
  const save = async (patch: Partial<Settings>) => {
    state.settings = { ...state.settings, ...patch }
    await store.saveSettings(state.settings)
    toast('Saved')
  }

  const segmented = <T extends string>(label: string, value: T, options: [T, string][], onPick: (v: T) => void) => {
    const buttons = options.map(([v, text]) => {
      const b = h('button', { class: 'seg', 'aria-pressed': String(v === value) }, text)
      b.addEventListener('click', () => {
        buttons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
        onPick(v)
      })
      return b
    })
    return h('div', { class: 'setting' }, h('span', {}, label), h('div', { class: 'segmented', role: 'group', 'aria-label': label }, ...buttons))
  }

  const rest = numberInput({ value: s.defaultRest, 'aria-label': 'Default rest in seconds', class: 'small' })
  rest.addEventListener('change', () => {
    const v = readNumber(rest)
    if (v == null) return toast('Enter the rest in seconds, for example 90.')
    void save({ defaultRest: Math.min(900, Math.round(v)) })
  })

  const height = h('input', { value: s.height, placeholder: `6'1"`, 'aria-label': 'Height', class: 'small', autocomplete: 'off' })
  height.addEventListener('change', () => void save({ height: height.value.trim() }))

  const download = async () => {
    const backup = await store.exportBackup()
    const blob = new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' })
    const a = h('a', { href: URL.createObjectURL(blob), download: `hoops-backup-${new Date().toISOString().slice(0, 10)}.json` })
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }

  const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', id: 'restore-file' })
  file.addEventListener('change', async () => {
    const f = file.files?.[0]
    file.value = ''
    if (!f) return
    try {
      const backup = parseBackup(await f.text())
      const ok = await confirmAction('Restore backup', `Replace everything here with ${backup.workouts.length} workouts and ${backup.sessions.length} sessions from the backup?`, 'Restore')
      if (!ok) return
      await store.importBackup(backup)
      await reload()
      toast('Backup restored')
      location.hash = '#/today'
    } catch (e) {
      toast((e as Error).message)
    }
  })

  const setupList = h('ul', { class: 'list' })
  const paintSetups = () => refill(setupList, ...state.settings.setups.map((st) => h('li', {},
    h('button', { class: 'list-row', onclick: async () => { if (await editSetup(st)) paintSetups() } },
      h('span', { class: 'grow' }, h('strong', {}, st.name + (st.id === currentSetup().id ? ' (last used)' : '')),
        h('small', {}, `${st.gear.length} pieces of equipment`)),
      icon('back')))))
  paintSetups()

  fill(root, 
    header('Settings'),
    h('section', { class: 'card' },
      h('h3', {}, 'Your setups'),
      h('p', { class: 'meta' }, 'Where you train and what each place has. Adding exercises and the check-in use them to swap what isn\'t there.'),
      setupList,
      h('button', { class: 'btn wide', onclick: async () => { if (await editSetup(null)) paintSetups() } }, icon('plus'), 'New setup'),
    ),
    h('section', { class: 'card' },
      segmented('Weight units', s.units, [['lb', 'lb'], ['kg', 'kg']], (v) => void save({ units: v })),
      segmented('Demo body', s.body, [['male', 'Male'], ['female', 'Female']], (v) => void save({ body: v })),
      h('label', { class: 'setting' }, h('span', {}, 'Rest for new exercises (seconds)'), rest),
      segmented('Basketball season', s.inSeason ? 'in' : 'off', [['in', 'In season'], ['off', 'Off season']], (v) => void save({ inSeason: v === 'in' })),
      h('p', { class: 'meta' }, 'In season, lower-body lifts go up 5 lb at a time instead of 10, and targets leave a rep or two in the tank.'),
      h('label', { class: 'setting' }, h('span', {}, 'Height'), height),
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Your data'),
      h('p', { class: 'meta' }, 'Workouts and logs are saved on this phone only. Download a backup now and then, and before you delete the app.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: download }, 'Download backup'),
        h('label', { class: 'btn', for: 'restore-file' }, 'Restore backup'), file,
      ),
    ),
    h('section', { class: 'card' },
      h('h3', {}, 'Add to your home screen'),
      h('p', { class: 'meta' }, 'In Safari, tap Share, then Add to Home Screen. The app then opens full screen and works offline.'),
    ),
    h('section', { class: 'card credits' },
      h('h3', {}, 'Credits'),
      h('p', {}, '3D exercises, body models and player: ',
        h('a', { href: 'https://github.com/cihataykas/talktofit-3d-exercises', target: '_blank', rel: 'noopener' }, 'talktofit-3d-exercises'),
        ', MIT License, copyright (c) 2026 Mustafa Cihat Aykaş. The movements are estimates rebuilt from video, not medical advice.'),
    ),
  )
}
