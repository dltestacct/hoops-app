import { latestBodyweight } from '../benchmarks'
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
  const reach = h('input', { value: s.reach ? String(s.reach) : '', placeholder: '96', 'aria-label': 'Standing reach in inches', class: 'small', inputmode: 'decimal', autocomplete: 'off' })
  reach.addEventListener('change', () => {
    const v = Number(reach.value.trim().replace(',', '.'))
    void save({ reach: v > 48 && v < 130 ? v : null })
  })

  const current = latestBodyweight(s.metrics)
  const weight = h('input', { value: current != null ? String(current) : '', placeholder: s.units === 'lb' ? '190' : '86', 'aria-label': `Body weight in ${s.units}`, class: 'small', inputmode: 'decimal', autocomplete: 'off' })
  weight.addEventListener('change', () => {
    const v = readNumber(weight)
    if (v == null || v < 60 || v > 500) return toast(`Enter your weight in ${s.units}, for example ${s.units === 'lb' ? 190 : 86}.`)
    // Logged as a weigh-in, so Benchmarks, Progress and first-time weights all use the same number.
    void save({ metrics: [...state.settings.metrics, { kind: 'bodyweight', value: v, at: Date.now() }] }).then(() => toast('Weight saved'))
  })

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
      // Stays on screen until the next try, so there's time to read it.
      restoreError.textContent = `Couldn't restore: ${(e as Error).message}`
    }
  })
  const restoreError = h('p', { class: 'error', role: 'alert' })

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
      h('h2', { class: 'card-title' }, 'Your setups'),
      h('p', { class: 'meta' }, 'Where you train and what each place has. Adding exercises and the check-in use them to swap what isn\'t there.'),
      setupList,
      h('button', { class: 'btn wide', onclick: async () => { if (await editSetup(null)) paintSetups() } }, icon('plus'), 'New setup'),
    ),
    h('section', { class: 'card' },
      h('h2', { class: 'card-title' }, 'Training'),
      segmented('Do you play basketball?', s.plays ? 'yes' : 'no', [['yes', 'Yes'], ['no', 'No']], (v) => void save({ plays: v === 'yes' }).then(() => renderSettings(root))),
      h('p', { class: 'meta' }, 'Yes shows game days in programs and asks "Hooping later today?" before a workout. No keeps it to general training.'),
      segmented('Weight units', s.units, [['lb', 'lb'], ['kg', 'kg']], (v) => void save({ units: v })),
      segmented('Demo body', s.body, [['male', 'Male'], ['female', 'Female']], (v) => void save({ body: v })),
      h('label', { class: 'setting' }, h('span', {}, 'Rest for new exercises (seconds)'), rest),
      s.plays && segmented('Basketball season', s.inSeason ? 'in' : 'off', [['in', 'In season'], ['off', 'Off season']], (v) => void save({ inSeason: v === 'in' })),
      s.plays && h('p', { class: 'meta' }, 'In season, lower-body lifts go up 5 lb at a time instead of 10, and targets stop a rep or two short of failure.'),
      h('label', { class: 'setting' }, h('span', {}, `Body weight (${s.units})`), weight),
      h('p', { class: 'meta' }, 'Used for strength for your size, your progress trend, and a cautious starting weight the first time you do a main lift.'),
      h('label', { class: 'setting' }, h('span', {}, 'Height'), height),
      s.plays && h('label', { class: 'setting' }, h('span', {}, 'Standing reach, inches (flat-footed, one arm up; for the rim milestones)'), reach),
    ),
    h('section', { class: 'card' },
      h('h2', { class: 'card-title' }, 'Your data'),
      h('p', { class: 'meta' }, 'Workouts and logs are saved on this phone only. Download a backup now and then, and before you delete the app.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: download }, 'Download backup'),
        h('label', { class: 'btn', for: 'restore-file' }, 'Restore backup'), file,
      ),
      restoreError,
    ),
    h('section', { class: 'card' },
      h('h2', { class: 'card-title' }, 'Add to your home screen'),
      h('p', { class: 'meta' }, 'In Safari, tap Share, then Add to Home Screen. The app then opens full screen and works offline.'),
    ),
    h('section', { class: 'card credits' },
      h('h2', { class: 'card-title' }, 'Credits'),
      h('p', {}, '3D exercises, body models and player: ',
        h('a', { href: 'https://github.com/cihataykas/talktofit-3d-exercises', target: '_blank', rel: 'noopener' }, 'talktofit-3d-exercises'),
        ', MIT License, copyright (c) 2026 Mustafa Cihat Aykaş. The movements are estimates rebuilt from video, not medical advice.'),
      h('p', {}, 'Number font: Barlow Condensed, SIL Open Font License 1.1.'),
    ),
  )
}
