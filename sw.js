// Keeps the page's own scripts and styles up to date.
//
// A static web server usually sends these files with no caching rules, so a
// browser may go on using old copies for days after the files are replaced.
// This worker makes the browser check with the server each time. Unchanged
// files are not downloaded again (the server answers "not modified"), and
// nothing is stored here. Layout data, API calls and other sites' addresses
// are not touched.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (request.destination !== 'script' && request.destination !== 'style') return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fresh(request));
});

// Asks the server whether the file changed (a cheap "not modified" answer when
// it did not), and marks the copy handed to the page as "check again next
// time", so the browser's in-memory copy cannot outlive an update either.
async function fresh(request) {
  const response = await fetch(request, { cache: 'no-cache' });
  if (!response.ok || response.redirected) return response;
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-cache');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
