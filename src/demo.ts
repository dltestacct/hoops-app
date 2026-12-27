/** The 3D demo, loaded only when a screen shows one, so the rest of the app opens fast. */
import { libraryExercise } from './catalog'
import type { Sex } from './model'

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
