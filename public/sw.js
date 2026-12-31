// Offline support. The app's own files: network first, so updates arrive, falling back to the saved copy.
// 3D motion files and exercise stills: saved after the first download and served from the phone after that (they never change).
const APP = 'hoops-app-v2'
const DEMOS = 'hoops-demos-v2'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(APP).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest'])))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== APP && k !== DEMOS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  // Exercise stills never change either: keep each after its first view.
  const still = url.origin === self.location.origin && url.pathname.includes('/thumbs/')
  if (url.hostname === 'raw.githubusercontent.com' || still) {
    event.respondWith(
      caches.open(DEMOS).then(async (cache) => {
        const hit = await cache.match(request)
        if (hit) return hit
        const response = await fetch(request)
        if (response.ok) cache.put(request, response.clone())
        return response
      }),
    )
    return
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(APP).then((c) => c.put(request, copy))
          }
          return response
        })
        .catch(async () => (await caches.match(request)) ?? (request.mode === 'navigate' ? caches.match('./index.html') : Response.error())),
    )
  }
})
