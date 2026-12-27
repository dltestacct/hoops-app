/** Small DOM helpers. Text always goes in through textContent, never as HTML. */

type Child = Node | string | number | null | undefined | false
type Attrs = Record<string, string | number | boolean | EventListener | null | undefined>

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue
    if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value as EventListener)
    else if (key === 'class') el.className = String(value)
    else if (value === true) el.setAttribute(key, '')
    else el.setAttribute(key, String(value))
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue
    el.append(child instanceof Node ? child : String(child))
  }
  return el
}

const PATHS: Record<string, string> = {
  today: 'M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 18l-6-6 6-6',
  up: 'M18 15l-6-6-6 6',
  down: 'M6 9l6 6 6-6',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  play: 'M7 4v16l13-8z',
  link: 'M9 15l6-6M10 6l1-1a4 4 0 0 1 6 6l-1 1M14 18l-1 1a4 4 0 0 1-6-6l1-1',
  unlink: 'M10 6l1-1a4 4 0 0 1 6 6l-1 1M14 18l-1 1a4 4 0 0 1-6-6l1-1M4 4l16 16',
  check: 'M5 12.5l4.5 4.5L19 7',
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  close: 'M6 6l12 12M18 6 6 18',
}

export function icon(name: keyof typeof PATHS | string, label?: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', 'icon')
  if (label) {
    svg.setAttribute('role', 'img')
    svg.setAttribute('aria-label', label)
  } else svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', PATHS[name] ?? '')
  svg.append(path)
  return svg
}

let toastTimer = 0
export function toast(text: string) {
  const el = document.getElementById('toast')!
  el.textContent = text
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => el.classList.remove('show'), 2600)
}

/** A bottom sheet. Resolves with the button pressed, or null when dismissed. */
export function sheet(title: string, body: Child | Child[], actions: { label: string; value: string; kind?: 'primary' | 'danger' }[]): Promise<string | null> {
  return new Promise((resolve) => {
    const close = (value: string | null) => {
      backdrop.remove()
      resolve(value)
    }
    const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('h2', {}, title),
      h('div', { class: 'sheet-body' }, body),
      h('div', { class: 'sheet-actions' },
        ...actions.map((a) => h('button', { class: `btn ${a.kind ?? ''}`, onclick: () => close(a.value) }, a.label)),
        h('button', { class: 'btn ghost', onclick: () => close(null) }, 'Cancel'),
      ),
    )
    const backdrop = h('div', { class: 'backdrop', onclick: (e: Event) => e.target === backdrop && close(null) }, panel)
    document.body.append(backdrop)
    panel.querySelector<HTMLElement>('input, button')?.focus()
  })
}

export function confirmAction(title: string, text: string, label: string): Promise<boolean> {
  return sheet(title, h('p', {}, text), [{ label, value: 'yes', kind: 'danger' }]).then((v) => v === 'yes')
}

export function header(title: string, opts: { back?: string | (() => void); action?: HTMLElement } = {}) {
  return h('header', { class: 'top' },
    typeof opts.back === 'function'
      ? h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: opts.back }, icon('back'))
      : opts.back ? h('a', { class: 'icon-btn', href: opts.back, 'aria-label': 'Back' }, icon('back')) : h('span', { class: 'icon-btn spacer' }),
    h('h1', {}, title),
    opts.action ?? h('span', { class: 'icon-btn spacer' }),
  )
}

export function dateLabel(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

export function numberInput(attrs: Attrs) {
  return h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', ...attrs })
}

/** Reads a decimal field; empty or invalid gives null. Accepts a comma as the decimal mark. */
export function readNumber(input: HTMLInputElement): number | null {
  const value = input.value.trim().replace(',', '.')
  if (!value) return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? n : null
}

type Kid = Node | string | null | undefined | false
/** append() that skips empty children, so screens can write `condition && h(...)`. */
export function fill(parent: Element, ...kids: Kid[]) {
  parent.append(...kids.filter((k): k is Node | string => k != null && k !== false))
}
export function refill(parent: Element, ...kids: Kid[]) {
  parent.replaceChildren(...kids.filter((k): k is Node | string => k != null && k !== false))
}
