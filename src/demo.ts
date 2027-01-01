/** The 3D demo, loaded only when a screen shows one, so the rest of the app opens fast. */
import { libraryExercise } from './catalog'
import type { Sex } from './model'
import type { BodyHit } from './player'

/**
 * Motion files come from the MIT-licensed talktofit-3d-exercises library, pinned to one commit so they never change
 * under the app. The service worker keeps each one after its first download, for use offline.
 */
export const DATA_URL = 'https://raw.githubusercontent.com/cihataykas/talktofit-3d-exercises/bb23e63eb1ffb52d192842584e12abadb783ffe4/data'

export interface Demo {
  show(mistake: { id: string; region: string } | null, wrong: boolean): void
  togglePlay(): boolean
  dispose(): void
}

/** Puts a demo of the exercise in `host`. Returns null when it has no 3D clip. */
export async function mountDemo(host: HTMLElement, exerciseId: string, body: Sex): Promise<Demo | null> {
  const exercise = libraryExercise(exerciseId)
  if (!exercise) return null
  host.classList.add('loading')
  host.replaceChildren()
  const canvas = document.createElement('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', `3D demo of ${exercise.name}. Drag to turn it.`)
  host.append(canvas)
  try {
    const { ExercisePlayer } = await import('./player')
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--muscle').trim() || '#f26a2e'
    const player = new ExercisePlayer(canvas, { data: DATA_URL, accent })
    const opacity = exercise.muscles.map(([, share]) => share)
    await player.load(exercise.id, body, opacity)
    host.classList.remove('loading')
    // With "reduce motion" on, the demo starts paused; a button plays it.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      player.pause()
      const btn = document.createElement('button')
      btn.className = 'btn demo-play'
      btn.textContent = 'Play demo'
      btn.addEventListener('click', () => {
        if (player.playing) player.pause()
        else player.play()
        btn.textContent = player.playing ? 'Pause demo' : 'Play demo'
      })
      host.append(btn)
    }
    return {
      show: (mistake, wrong) => player.compare(mistake, wrong),
      togglePlay() {
        if (player.playing) player.pause()
        else player.play()
        return player.playing
      },
      dispose: () => player.dispose(),
    }
  } catch {
    host.classList.remove('loading')
    host.replaceChildren(Object.assign(document.createElement('p'), {
      className: 'demo-error',
      textContent: navigator.onLine ? "The 3D demo couldn't load. Try again later." : "You're offline, and this demo hasn't been opened before.",
    }))
    return null
  }
}

export interface BodyPicker {
  mark(points: number[][]): void
  dispose(): void
}

/** A still 3D body to tap where it hurts. Resolves null when it can't load, so the screen falls back to a list. */
export async function mountBody(host: HTMLElement, body: Sex, onTap: (hit: BodyHit) => void): Promise<BodyPicker | null> {
  host.classList.add('loading')
  host.replaceChildren()
  const canvas = document.createElement('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', '3D body. Drag to turn it, pinch to zoom, tap where it hurts.')
  host.append(canvas)
  try {
    const { ExercisePlayer } = await import('./player')
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--muscle').trim() || '#f26a2e'
    const player = new ExercisePlayer(canvas, { data: DATA_URL, accent, onTap })
    // A standing pose: the first frame of the bodyweight squat.
    await player.load('bodyweight-squat', body, [])
    player.holdStill(0)
    host.classList.remove('loading')
    return { mark: (points) => player.mark(points, 0.07), dispose: () => player.dispose() }
  } catch {
    host.classList.remove('loading')
    host.replaceChildren()
    return null
  }
}
