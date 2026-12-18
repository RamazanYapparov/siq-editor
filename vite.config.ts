import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  build: { license: { fileName: 'third-party-licenses.txt' } },
  plugins: [react(), {
    name: 'offline-shell', apply: 'build', enforce: 'post',
    generateBundle(_, bundle) {
      const files = ['./', './index.html', './mark.svg', ...Object.keys(bundle).filter(name => name.startsWith('assets/'))]
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const prefix = 'siq-editor:' + self.registration.scope + ':'
const version = prefix + '${Date.now()}'
self.addEventListener('install', e => e.waitUntil(caches.open(version).then(cache => cache.addAll(${JSON.stringify(files)}))))
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== version) await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return
  e.respondWith(caches.open(version).then(async cache => await cache.match(e.request, {ignoreSearch:true}) || fetch(e.request)))
})` })
    },
  }],
})
