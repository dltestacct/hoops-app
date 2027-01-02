/**
 * The calendar: program sessions on their days (with moves), what you did, what you missed, games and pickup runs.
 * Also an .ics file so upcoming sessions can go into Apple Calendar. Pure functions, no DOM.
 */
import { weekStart } from './dashboard'
import type { Activity, ActiveProgramRef, Session, Workout } from './model'
import { doneSessions, planWeeks, sessionSummary, type Program } from './programs'

const DAY = 864e5

/** "2027-01-04" for a local day. */
export function dayKey(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const midnight = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
const addDays = (t: number, n: number) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime() }

export interface PlannedSession { key: string; week: number; day: number; date: number; title: string }

/**
 * Every session of a program on a date. Done ones sit on the day you did them; the rest follow in order on your
 * lift days from today on (a missed day pushes the plan back, it doesn't skip a workout). Moved ones go where you put them.
 */
export function plannedSessions(a: ActiveProgramRef, p: Program, sessions: Session[] = [], now = Date.now()): PlannedSession[] {
  const weeks = planWeeks(p, a.weeks)
  const lift = a.liftDays.length ? a.liftDays : p.days.map((_, i) => i + 1)
  const perWeek = Math.max(1, Math.min(lift.length, 7))
  const prefix = `prog:${a.id}:`
  const doneAt = new Map<string, number>()
  for (const s of sessions) {
    if (s.endedAt != null && s.sets.length && s.workout.startsWith(prefix) && s.startedAt >= a.startedAt) doneAt.set(s.workout.slice(prefix.length), s.startedAt)
  }
  const today = midnight(now)
  // Today is taken if a program workout was already done today.
  let cursor = [...doneAt.values()].some((t) => midnight(t) === today) ? addDays(today, 1) : Math.max(today, midnight(a.startedAt))
  const nextLiftDay = () => {
    while (!lift.includes(new Date(cursor).getDay())) cursor = addDays(cursor, 1)
    const d = cursor
    cursor = addDays(cursor, 1)
    return d
  }
  const out: PlannedSession[] = []
  for (const w of weeks) {
    for (let d = 0; d < perWeek; d++) {
      const key = `w${w.week}d${d}`
      const moved = a.moves?.[key]
      const date = doneAt.has(key) ? midnight(doneAt.get(key)!) : moved != null && moved >= today ? midnight(moved) : nextLiftDay()
      const { template } = sessionSummary(p, a.weeks, w.week, d, a.liftDays, a.gameDays)
      out.push({ key, week: w.week, day: d, date, title: `${p.name}: Week ${w.week} · ${w.test ? 'Test day' : template.name}` })
    }
  }
  return out
}

export type Mark = 'done' | 'planned' | 'missed' | 'game' | 'pickup' | 'recovery'

export interface CalendarDay {
  key: string
  date: number
  inMonth: boolean
  today: boolean
  marks: Mark[]
  sessions: Session[]
  planned: PlannedSession[]
  activities: Activity[]
  /** Saved workouts planned on this weekday (from today on, when no program is running). */
  workouts: Workout[]
}

export interface CalendarInput {
  program: ActiveProgramRef | null
  programDef?: Program
  sessions: Session[]
  workouts: Workout[]
  activities: Activity[]
  now?: number
}

/** A month as whole weeks, Monday first, with what happened or is planned each day. */
export function monthGrid(year: number, month: number, input: CalendarInput) {
  const now = input.now ?? Date.now()
  const today = dayKey(now)
  const start = weekStart(new Date(year, month, 1).getTime())
  const last = new Date(year, month + 1, 0).getTime()
  const end = addDays(weekStart(last), 7)
  const p = input.programDef
  const planned = input.program && p ? plannedSessions(input.program, p, input.sessions, now) : []
  const done = input.program ? doneSessions(input.program, input.sessions) : new Set<string>()
  const finished = input.sessions.filter((s) => s.endedAt != null && s.sets.length > 0)
  const days: CalendarDay[] = []
  for (let t = start; t < end; t = addDays(t, 1)) {
    const key = dayKey(t)
    const sessions = finished.filter((s) => dayKey(s.startedAt) === key)
    const plans = planned.filter((x) => dayKey(x.date) === key)
    const activities = input.activities.filter((x) => dayKey(x.at) === key)
    const future = key >= today
    const workouts = !input.program && future ? input.workouts.filter((w) => w.days.includes(new Date(t).getDay())) : []
    const marks: Mark[] = []
    if (sessions.length) marks.push('done')
    if (sessions.some((s) => s.recovery?.length)) marks.push('recovery')
    if (plans.some((x) => !done.has(x.key)) && future) marks.push('planned')
    // A lift day since the program started that passed with no workout at all.
    const a = input.program
    if (a && key < today && t >= midnight(a.startedAt) && !sessions.length && (a.liftDays.length ? a.liftDays : [1, 3, 5]).includes(new Date(t).getDay())) marks.push('missed')
    if (workouts.length && !sessions.length) marks.push('planned')
    if (input.program && input.program.gameDays.includes(new Date(t).getDay()) && t >= midnight(input.program.startedAt)) marks.push('game')
    if (activities.some((x) => x.kind === 'pickup')) marks.push('pickup')
    if (activities.some((x) => x.kind === 'game') && !marks.includes('game')) marks.push('game')
    days.push({ key, date: t, inMonth: new Date(t).getMonth() === month, today: key === today, marks: [...new Set(marks)], sessions, planned: plans, activities, workouts })
  }
  return { year, month, days }
}

/** An all-day event per session, for Apple Calendar (or Google). Re-download after moving things. */
export function toIcs(sessions: PlannedSession[]): string {
  const date = (t: number) => dayKey(t).replace(/-/g, '')
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const escape = (s: string) => s.replace(/([,;\\])/g, '\\$1')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hoops//Training plan//EN', 'CALSCALE:GREGORIAN']
  for (const x of sessions) {
    lines.push('BEGIN:VEVENT', `UID:hoops-${x.key}-${date(x.date)}@hoops-app`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date(x.date)}`, `DTEND;VALUE=DATE:${date(x.date + DAY * 1.5)}`, `SUMMARY:${escape(x.title)}`, 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}
