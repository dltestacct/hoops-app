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
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16v-5M12 8h.01',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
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
/** A short message. With an action (like Undo) it stays longer and the button runs it once. */
export function toast(text: string, action?: { label: string; run: () => void }) {
  const el = document.getElementById('toast')!
  el.replaceChildren(document.createTextNode(text))
  if (action) {
    const btn = h('button', { class: 'toast-action', onclick: () => { el.classList.remove('show'); action.run() } }, action.label)
    el.append(btn)
  }
  el.classList.toggle('has-action', !!action)
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => el.classList.remove('show'), action ? 6000 : 2600)
}

/**
 * Keeps keyboard focus inside a dialog, closes it on Escape, and returns focus to where it came from.
 * Returns a cleanup to call when the dialog closes.
 */
const dialogStack: HTMLElement[] = []
export function trapFocus(panel: HTMLElement, onEscape: () => void): () => void {
  const opener = document.activeElement as HTMLElement | null
  dialogStack.push(panel)
  const onKey = (e: KeyboardEvent) => {
    // Only the topmost dialog answers, so Escape in a sheet over the browser closes just the sheet.
    if (dialogStack[dialogStack.length - 1] !== panel) return
    if (e.key === 'Escape') {
      e.preventDefault()
      onEscape()
      return
    }
    if (e.key !== 'Tab') return
    const items = [...panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent !== null)
    if (!items.length) return
    const first = items[0], last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }
  document.addEventListener('keydown', onKey)
  return () => {
    document.removeEventListener('keydown', onKey)
    dialogStack.splice(dialogStack.indexOf(panel), 1)
    if (opener && document.contains(opener)) opener.focus({ preventScroll: true })
  }
}

/** A bottom sheet (a centered dialog on desktop). Resolves with the button pressed, or null when dismissed. */
export function sheet(title: string, body: Child | Child[], actions: { label: string; value: string; kind?: 'primary' | 'danger' | 'muted' }[], opts: { focusField?: boolean; cancelLabel?: string } = {}): Promise<string | null> {
  return new Promise((resolve) => {
    let release = () => {}
    const close = (value: string | null) => {
      release()
      backdrop.remove()
      resolve(value)
    }
    const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('h2', {}, title),
      h('div', { class: 'sheet-body' }, body),
      h('div', { class: 'sheet-actions' },
        ...actions.map((a) => h('button', { class: `btn ${a.kind ?? ''}`, onclick: () => close(a.value) }, a.label)),
        h('button', { class: 'btn ghost', onclick: () => close(null) }, opts.cancelLabel ?? 'Cancel'),
      ),
    )
    const backdrop = h('div', { class: 'backdrop', onclick: (e: Event) => e.target === backdrop && close(null) }, panel)
    document.body.append(backdrop)
    release = trapFocus(panel, () => close(null))
    // A field first if there is one. With a danger action, Cancel gets focus so Enter never deletes.
    const danger = actions.some((a) => a.kind === 'danger')
    // Steppers and chips shouldn't pop the keyboard open; those sheets pass focusField: false.
    const field = opts.focusField === false ? null : panel.querySelector<HTMLElement>('input, select, textarea')
    const cancel = panel.querySelector<HTMLElement>('.sheet-actions .ghost')
    ;(field ?? (danger ? cancel : panel.querySelector<HTMLElement>('.sheet-actions button')))?.focus()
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

export interface SwipeAction { label: string; icon: string; kind?: 'danger' | 'edit'; run: () => void }

let openSwipe: HTMLElement | null = null

/**
 * A list row you swipe left to reveal actions (like Mail): Edit, Delete. The tray stays hidden until you swipe, so
 * the same actions also live on the detail screens (the editor, the session page) for keyboard and screen readers.
 */
export function swipeRow(content: HTMLElement, actions: SwipeAction[]) {
  const width = actions.length * 76
  const tray = h('div', { class: 'swipe-actions' }, ...actions.map((a) =>
    h('button', { class: `swipe-btn ${a.kind ?? ''}`, 'aria-label': a.label, onclick: (e: Event) => { e.stopPropagation(); close(); a.run() } }, icon(a.icon), h('span', {}, a.label.split(' ')[0]))))
  const face = h('div', { class: 'swipe-face' }, content)
  const row = h('div', { class: 'swipe-row' }, tray, face)
  let startX = 0, startY = 0, dx = 0, dragging = false, decided = false, base = 0
  const set = (x: number, animate: boolean) => {
    face.style.transition = animate ? 'transform .2s ease' : 'none'
    face.style.transform = x ? `translateX(${x}px)` : ''
  }
  const open = () => { if (openSwipe && openSwipe !== row) openSwipe.dispatchEvent(new Event('swipe-close')); openSwipe = row; base = -width; set(-width, true); row.classList.add('open') }
  const close = () => { base = 0; set(0, true); row.classList.remove('open'); if (openSwipe === row) openSwipe = null }
  row.addEventListener('swipe-close', close)
  // Links and images would start a native drag with a mouse; the swipe handles it instead.
  face.addEventListener('dragstart', (e) => e.preventDefault())
  face.addEventListener('pointerdown', (e) => { startX = e.clientX; startY = e.clientY; dx = 0; dragging = true; decided = false })
  face.addEventListener('pointermove', (e) => {
    if (!dragging) return
    const mx = e.clientX - startX, my = e.clientY - startY
    if (!decided) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
      decided = true
      if (Math.abs(my) > Math.abs(mx)) { dragging = false; return }
      face.setPointerCapture(e.pointerId)
      row.classList.add('dragging')
    }
    dx = mx
    set(Math.min(0, Math.max(-width - 24, base + dx)), false)
  })
  const end = () => {
    if (!dragging) return
    dragging = false
    row.classList.remove('dragging')
    if (!decided) return
    if (base + dx < -width / 2) open(); else close()
  }
  face.addEventListener('pointerup', end)
  face.addEventListener('pointercancel', end)
  // A swipe shouldn't also count as a tap on the row's link.
  face.addEventListener('click', (e) => {
    if (decided || row.classList.contains('open')) { e.preventDefault(); e.stopPropagation(); if (!decided) close(); decided = false }
  }, true)
  return row
}
